/**
 * Damped orbit camera: follows the hero, pans across the arena, zooms within
 * limits and never dips under the terrain. A look-lift keeps a strip of
 * horizon and sky visible at tactical angles.
 */
import * as THREE from 'three';
import { heightAt } from '../game/arena/heightfield';
import { PLAY_RADIUS } from '../game/arena/layout';
import { clamp, damp, dampAngle, lerp, type Vec2 } from '../game/core/math';

export const CAMERA_LIMITS = {
  elevation: [0.27, 1.22] as const,
  distance: [7, 46] as const,
};
const DEFAULT_ELEVATION = 0.55;
const DEFAULT_DISTANCE = 18.5;
const BASE_FOV = 46;

interface Pose {
  target: THREE.Vector3;
  yaw: number;
  elevation: number;
  distance: number;
}

const clonePose = (pose: Pose): Pose => ({ ...pose, target: pose.target.clone() });

export class CameraController {
  readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.5, 900);
  private desired: Pose = { target: new THREE.Vector3(), yaw: 0, elevation: DEFAULT_ELEVATION, distance: DEFAULT_DISTANCE };
  private current: Pose = clonePose(this.desired);
  following = true;
  /** Right-to-left interface: the menu sits on the right. */
  mirrored = false;
  private trauma = 0;
  private shakeScale = 1;
  private portraitZoom = 1;

  get yaw() {
    return this.current.yaw;
  }

  /** Point on the arena the camera is looking at. */
  get focus(): Readonly<THREE.Vector3> {
    return this.current.target;
  }

  setShakeScale(scale: number) {
    this.shakeScale = scale;
  }

  resize(width: number, height: number) {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    // Portrait screens widen the lens and step back to keep the arena visible.
    const halfTan = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * Math.max(1, 1.15 / aspect);
    this.camera.fov = clamp(THREE.MathUtils.radToDeg(Math.atan(halfTan)) * 2, BASE_FOV, 64);
    this.portraitZoom = aspect < 1 ? 1.15 : 1;
    this.camera.updateProjectionMatrix();
  }

  private heroPose(hero: Vec2, facing: number): Pose {
    return {
      target: new THREE.Vector3(hero.x, heightAt(hero.x, hero.z) + 1.1, hero.z),
      // Behind the hero's back.
      yaw: facing + Math.PI,
      elevation: DEFAULT_ELEVATION,
      distance: DEFAULT_DISTANCE,
    };
  }

  /** Smooth return behind the hero (C / V or the HUD button). */
  recenter(hero: Vec2, facing: number) {
    this.desired = this.heroPose(hero, facing);
    this.following = true;
  }

  snapTo(hero: Vec2, facing: number) {
    this.recenter(hero, facing);
    this.current = clonePose(this.desired);
  }

  /** Continue smoothly from wherever the camera is now (menu to game). */
  adopt(hero: Vec2, facing: number) {
    this.recenter(hero, facing);
    const offset = this.camera.position.clone().sub(this.desired.target);
    const distance = offset.length();
    this.current = {
      target: this.desired.target.clone(),
      yaw: Math.atan2(offset.x, offset.z),
      elevation: Math.asin(clamp(offset.y / distance, -1, 1)),
      distance,
    };
  }

  orbit(dx: number, dy: number) {
    this.desired.yaw -= dx * 0.0055;
    this.desired.elevation = clamp(this.desired.elevation + dy * 0.0045, ...CAMERA_LIMITS.elevation);
  }

  rotate(radians: number) {
    this.desired.yaw += radians;
  }

  zoom(factor: number) {
    this.desired.distance = clamp(this.desired.distance * factor, ...CAMERA_LIMITS.distance);
  }

  /** Screen-space drag in pixels: the ground follows the pointer. */
  pan(dx: number, dy: number, viewportHeight: number) {
    const scale = (this.current.distance * 1.25) / Math.max(320, viewportHeight);
    this.panGround(-dx * scale, dy * scale * 1.3);
  }

  /** Move the focus by `right` and `forward` metres relative to the view. */
  panGround(right: number, forward: number) {
    const sin = Math.sin(this.current.yaw);
    const cos = Math.cos(this.current.yaw);
    const target = this.desired.target;
    target.x += cos * right - sin * forward;
    target.z += -sin * right - cos * forward;
    const r = Math.hypot(target.x, target.z);
    if (r > PLAY_RADIUS) {
      target.x *= PLAY_RADIUS / r;
      target.z *= PLAY_RADIUS / r;
    }
    this.following = false;
  }

  shake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount * this.shakeScale);
  }

  /**
   * Cinematic framing for the main menu with pointer parallax. The hero stands
   * opposite the menu column: screen right, or left in right-to-left layouts.
   */
  menuView(dt: number, hero: THREE.Vector3, facing: number, parallaxX: number, parallaxY: number) {
    const portrait = this.camera.aspect < 0.9;
    const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
    const screenRight = new THREE.Vector3(-Math.cos(facing), 0, Math.sin(facing));
    const side = portrait ? 0 : this.mirrored ? -1 : 1;
    const distance = portrait ? 6.4 : 5.2;
    const position = hero
      .clone()
      .addScaledVector(forward, -distance)
      .addScaledVector(screenRight, -parallaxX * 0.45 - side * 0.6)
      .add(new THREE.Vector3(0, 2.05 + parallaxY * 0.3, 0));
    const look = hero
      .clone()
      .addScaledVector(screenRight, side * -1.75)
      .add(new THREE.Vector3(0, portrait ? 0.55 : 1.55, 0));
    position.y = Math.max(position.y, heightAt(position.x, position.z) + 1.2);
    const k = 1 - Math.exp(-dt * 3);
    this.camera.position.lerp(position, k);
    const current = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).multiplyScalar(distance).add(this.camera.position);
    this.camera.lookAt(current.lerp(look, lerp(k, 1, 0.3)));
  }

  snapMenu(hero: THREE.Vector3, facing: number) {
    this.camera.position.copy(hero);
    this.menuView(100, hero, facing, 0, 0);
    this.menuView(100, hero, facing, 0, 0);
  }

  update(dt: number, hero: Vec2) {
    if (this.following) {
      this.desired.target.set(hero.x, heightAt(hero.x, hero.z) + 1.1, hero.z);
    } else {
      this.desired.target.y = heightAt(this.desired.target.x, this.desired.target.z) + 1.1;
    }
    const c = this.current;
    const d = this.desired;
    c.target.x = damp(c.target.x, d.target.x, 9, dt);
    c.target.y = damp(c.target.y, d.target.y, 6, dt);
    c.target.z = damp(c.target.z, d.target.z, 9, dt);
    c.yaw = dampAngle(c.yaw, d.yaw, 10, dt);
    c.elevation = damp(c.elevation, d.elevation, 10, dt);
    c.distance = damp(c.distance, d.distance, 8, dt);

    const distance = c.distance * this.portraitZoom;
    const horizontal = Math.cos(c.elevation) * distance;
    this.camera.position.set(
      c.target.x + Math.sin(c.yaw) * horizontal,
      c.target.y + Math.sin(c.elevation) * distance,
      c.target.z + Math.cos(c.yaw) * horizontal,
    );
    const floor = heightAt(this.camera.position.x, this.camera.position.z) + 1.5;
    if (this.camera.position.y < floor) this.camera.position.y = floor;
    this.camera.lookAt(c.target);
    const [low, high] = CAMERA_LIMITS.elevation;
    this.camera.rotateX(lerp(0.2, 0.03, clamp((c.elevation - low) / (high - low), 0, 1)));

    if (this.trauma > 0) {
      const t = performance.now() * 0.05;
      const power = this.trauma * this.trauma * 0.35;
      this.camera.position.x += Math.sin(t * 1.3) * power;
      this.camera.position.y += Math.sin(t * 1.7 + 2) * power;
      this.camera.rotateZ(Math.sin(t * 1.1 + 4) * power * 0.04);
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
    }
  }
}
