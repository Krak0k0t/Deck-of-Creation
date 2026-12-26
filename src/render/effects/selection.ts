/** Organic selection wreaths, destination marks and the Ultra aim arc. */
import * as THREE from 'three';
import { heightAt } from '../../game/arena/heightfield';
import type { Vec2 } from '../../game/core/math';
import type { BuildContext } from '../context';
import type { EntityVisual } from '../visuals';

function leafGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.quadraticCurveTo(0.34, -0.05, 0, 0.5);
  shape.quadraticCurveTo(-0.34, -0.05, 0, -0.5);
  return new THREE.ShapeGeometry(shape, 6).rotateX(-Math.PI / 2);
}

function glowMaterial(color: string, intensity: number) {
  return new THREE.MeshStandardMaterial({
    color: '#000000',
    emissive: color,
    emissiveIntensity: intensity,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
}

/** A ring of small leaves that hugs the ground around the selection. */
export class Wreath {
  readonly root = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly count = 40;
  private target: EntityVisual | null = null;
  private radius = 1;
  private pulse = 0;

  constructor(color: string, intensity: number, private readonly spin: number) {
    this.material = glowMaterial(color, intensity);
    this.mesh = new THREE.InstancedMesh(leafGeometry(), this.material, this.count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.root.add(this.mesh);
    this.root.visible = false;
  }

  attach(target: EntityVisual | null, color?: string) {
    if (color) this.material.emissive.set(color);
    if (target !== this.target) this.pulse = 1;
    this.target = target;
    this.root.visible = !!target;
    if (target) this.radius = Math.min(3.4, target.radius * 1.12 + 0.28);
  }

  update(dt: number, time: number) {
    const target = this.target;
    if (!target) return;
    this.pulse = Math.max(0, this.pulse - dt * 2.5);
    const dummy = new THREE.Object3D();
    const radius = this.radius * (1 + this.pulse * 0.35);
    for (let i = 0; i < this.count; i++) {
      const a = (i / this.count) * Math.PI * 2 + time * this.spin;
      const r = radius + Math.sin(i * 2.4 + time * 2) * 0.04;
      const x = target.anchor.x + Math.sin(a) * r;
      const z = target.anchor.z + Math.cos(a) * r;
      const y = Math.max(heightAt(x, z), target.anchor.y - 0.6) + 0.07;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, a + Math.PI / 2 + (i % 2 ? 0.55 : -0.55), 0);
      dummy.scale.setScalar(0.24 + (i % 3) * 0.03);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/** Where the hero was ordered to go: three leaves folding into the spot. */
export class DestinationMark {
  readonly root = new THREE.Group();
  private readonly material = glowMaterial('#8ff5c8', 1.8);
  private readonly geometry = leafGeometry();
  private age = 10;

  constructor() {
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / 3) * Math.PI * 2;
      const leaf = new THREE.Mesh(this.geometry, this.material);
      leaf.position.z = 0.42;
      leaf.scale.setScalar(0.34);
      pivot.add(leaf);
      this.root.add(pivot);
    }
    this.root.visible = false;
  }

  show(point: Vec2) {
    this.root.position.set(point.x, heightAt(point.x, point.z) + 0.1, point.z);
    this.age = 0;
    this.root.visible = true;
  }

  hide() {
    this.root.visible = false;
  }

  update(dt: number) {
    if (!this.root.visible) return;
    this.age += dt;
    this.root.rotation.y += dt * 1.8;
    const k = Math.max(0.55, 1.5 - this.age * 2.4);
    this.root.scale.setScalar(k);
    this.material.opacity = Math.max(0, 1 - Math.max(0, this.age - 2.5));
    if (this.age > 3.5) this.hide();
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Dotted arc from the hero to the hovered ground (Ultra quality). */
export class AimArc {
  readonly root: THREE.InstancedMesh;
  private readonly material: THREE.MeshStandardMaterial;

  constructor(ctx: BuildContext) {
    this.material = glowMaterial('#ffe2a0', 2);
    this.material.map = ctx.textures.dot;
    this.root = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), this.material, 24);
    this.root.frustumCulled = false;
    this.root.visible = false;
  }

  set(from: THREE.Vector3 | null, to: THREE.Vector3 | null, time: number) {
    this.root.visible = !!from && !!to;
    if (!from || !to) return;
    const dummy = new THREE.Object3D();
    const height = Math.min(3, from.distanceTo(to) * 0.16);
    for (let i = 0; i < 24; i++) {
      const t = (i + ((time * 2) % 1)) / 25;
      dummy.position.lerpVectors(from, to, t);
      dummy.position.y += 4 * height * t * (1 - t) + 0.15;
      dummy.scale.setScalar(0.6 + t * 0.6);
      dummy.updateMatrix();
      this.root.setMatrixAt(i, dummy.matrix);
    }
    this.root.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.root.geometry.dispose();
    this.material.dispose();
  }
}
