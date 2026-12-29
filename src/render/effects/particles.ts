/**
 * Ambient particles animated on the GPU (motes, fireflies, embers, spores,
 * falling leaves) plus a small CPU pool for bursts such as landing dust.
 */
import * as THREE from 'three';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';

type Kind = 'mote' | 'firefly' | 'ember' | 'spore' | 'leaf';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uScale;
  uniform int uKind;
  uniform vec3 uCenter;
  attribute vec4 seed;
  varying float vAlpha;
  varying float vSpin;
  void main() {
    vec3 p = position;
    float t = uTime;
    vAlpha = 1.0;
    vSpin = 0.0;
    if (uKind == 0) {
      p += vec3(sin(t * 0.21 + seed.x * 6.3), sin(t * 0.17 + seed.y * 6.3) * 0.6, cos(t * 0.19 + seed.z * 6.3)) * 1.1;
      vAlpha = 0.45 + 0.55 * sin(t * (0.8 + seed.w) + seed.x * 20.0);
    } else if (uKind == 1) {
      p += vec3(sin(t * (0.5 + seed.x) + seed.y * 9.0), sin(t * 0.9 + seed.z * 9.0) * 0.45, cos(t * (0.4 + seed.z) + seed.x * 9.0)) * 1.4;
      vAlpha = smoothstep(0.2, 0.9, sin(t * (1.1 + seed.w) + seed.w * 30.0));
    } else if (uKind == 2) {
      float life = fract(t * (0.25 + seed.x * 0.35) + seed.w);
      p += vec3(sin(life * 6.0 + seed.y * 6.3) * 0.35, life * (1.6 + seed.z), cos(life * 5.0 + seed.x * 6.3) * 0.35) * vec3(life, 1.0, life);
      vAlpha = (1.0 - life) * smoothstep(0.0, 0.1, life);
    } else if (uKind == 3) {
      float life = fract(t * (0.08 + seed.x * 0.08) + seed.w);
      p += vec3(sin(life * 4.0 + seed.y * 6.3) * 0.4, life * 1.8, cos(life * 3.0 + seed.z * 6.3) * 0.4);
      vAlpha = sin(life * 3.14159);
    } else {
      float life = fract(t * (0.05 + seed.x * 0.04) + seed.w);
      p += vec3(sin(t * 0.8 + seed.y * 6.3) * 0.8 + life * 2.0, -life * 6.5, cos(t * 0.6 + seed.z * 6.3) * 0.8);
      vSpin = t * (1.0 + seed.y * 2.0) + seed.z * 6.3;
      vAlpha = smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.85, life);
    }
    vec4 world = modelMatrix * vec4(p + uCenter, 1.0);
    vec4 view = viewMatrix * world;
    gl_Position = projectionMatrix * view;
    // Particles drifting past the lens fade out instead of turning into blobs.
    vAlpha *= smoothstep(1.5, 5.0, -view.z);
    gl_PointSize = min(uSize * (0.6 + seed.w * 0.8) * uScale / max(1.0, -view.z), uScale * uSize * 0.12);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uIntensity;
  varying float vAlpha;
  varying float vSpin;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float c = cos(vSpin);
    float s = sin(vSpin);
    uv = mat2(c, -s, s, c) * uv + 0.5;
    float a = texture2D(uMap, uv).a * vAlpha;
    if (a < 0.02) discard;
    gl_FragColor = vec4(uColor * uIntensity, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface EmitterSpec {
  kind: Kind;
  count: number;
  color: string;
  size: number;
  intensity: number;
  additive: boolean;
  positions: (i: number, random: ReturnType<typeof createRandom>) => THREE.Vector3;
}

const KIND_INDEX: Record<Kind, number> = { mote: 0, firefly: 1, ember: 2, spore: 3, leaf: 4 };

function emitter(ctx: BuildContext, spec: EmitterSpec, scale: THREE.IUniform<number>) {
  const random = createRandom(spec.count * 7 + KIND_INDEX[spec.kind]);
  const positions = new Float32Array(spec.count * 3);
  const seeds = new Float32Array(spec.count * 4);
  for (let i = 0; i < spec.count; i++) {
    spec.positions(i, random).toArray(positions, i * 3);
    seeds.set([random.next(), random.next(), random.next(), random.next()], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: ctx.shared.time,
      uSize: { value: spec.size },
      uScale: scale,
      uKind: { value: KIND_INDEX[spec.kind] },
      uCenter: { value: new THREE.Vector3() },
      uMap: { value: spec.kind === 'leaf' ? ctx.textures.leafSprite : ctx.textures.dot },
      uColor: { value: new THREE.Color(spec.color) },
      uIntensity: { value: spec.intensity },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}

export interface Emitters {
  motes: THREE.Vector3[];
  embers: THREE.Vector3[];
  spores: THREE.Vector3[];
  fireflies: THREE.Vector3[];
  leaves: THREE.Vector3[];
}

/** `scale` converts world-space sizes to pixels; update it on resize. */
export function createAmbientParticles(ctx: BuildContext, sources: Emitters, scale: THREE.IUniform<number>): SceneElement {
  const root = new THREE.Group();
  const around = (centers: THREE.Vector3[], spread: number, height: number) => (i: number, random: ReturnType<typeof createRandom>) => {
    const c = centers[i % centers.length]!;
    return new THREE.Vector3(c.x + random.range(-spread, spread), c.y + random.range(0, height), c.z + random.range(-spread, spread));
  };
  let density = -1;
  let fireflies = false;
  let leaves = false;
  const clear = () => {
    for (const child of [...root.children]) {
      const points = child as THREE.Points;
      points.geometry.dispose();
      (points.material as THREE.Material).dispose();
      root.remove(points);
    }
  };
  const applyQuality = (profile: QualityProfile) => {
    if (profile.particles === density && profile.fireflies === fireflies && profile.fallingLeaves === leaves) return;
    density = profile.particles;
    fireflies = profile.fireflies;
    leaves = profile.fallingLeaves;
    clear();
    if (!density) return;
    const n = (count: number) => Math.max(1, Math.round(count * density));
    const specs: EmitterSpec[] = [
      { kind: 'mote', count: n(380), color: '#e0c282', size: 0.11, intensity: 1.5, additive: true, positions: around(sources.motes, 8, 4) },
      { kind: 'ember', count: n(160), color: '#d97d3a', size: 0.09, intensity: 2.4, additive: true, positions: around(sources.embers, 0.2, 0.3) },
      { kind: 'spore', count: n(120), color: '#78c9bc', size: 0.1, intensity: 1.9, additive: true, positions: around(sources.spores, 1.3, 0.6) },
    ];
    if (fireflies) {
      specs.push({ kind: 'firefly', count: n(150), color: '#dcd38a', size: 0.14, intensity: 2.0, additive: true, positions: around(sources.fireflies, 6, 1.8) });
    }
    if (leaves) {
      specs.push({ kind: 'leaf', count: 140, color: '#7b9464', size: 0.2, intensity: 0.55, additive: false, positions: around(sources.leaves, 5, 2) });
    }
    for (const spec of specs) root.add(emitter(ctx, spec, scale));
  };
  applyQuality(ctx.profile);
  return { root, applyQuality };
}

/** Short-lived bursts: landing dust, sparks, selection glints. */
export class BurstPool {
  readonly points: THREE.Points;
  private readonly position: THREE.BufferAttribute;
  private readonly color: THREE.BufferAttribute;
  private readonly data: { velocity: THREE.Vector3; life: number; max: number; gravity: number; color: THREE.Color }[];
  private cursor = 0;
  private alive = 0;
  enabled = true;

  constructor(dot: THREE.Texture, capacity = 260) {
    const geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.color = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('color', this.color);
    const material = new THREE.PointsMaterial({
      size: 0.16,
      map: dot,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.data = Array.from({ length: capacity }, () => ({ velocity: new THREE.Vector3(), life: 0, max: 1, gravity: 0, color: new THREE.Color() }));
  }

  spawn(origin: THREE.Vector3, count: number, color: string, speed: number, lift: number, life: number, gravity: number) {
    if (!this.enabled) return;
    for (let i = 0; i < count; i++) {
      const index = this.cursor++ % this.data.length;
      const particle = this.data[index]!;
      const angle = Math.random() * Math.PI * 2;
      const force = speed * (0.4 + Math.random() * 0.6);
      particle.velocity.set(Math.cos(angle) * force, lift * (0.3 + Math.random()), Math.sin(angle) * force);
      particle.life = particle.max = life * (0.6 + Math.random() * 0.6);
      particle.gravity = gravity;
      particle.color.set(color);
      this.position.setXYZ(index, origin.x + Math.cos(angle) * 0.25, origin.y, origin.z + Math.sin(angle) * 0.25);
    }
    this.alive = Math.max(this.alive, life * 1.3);
    this.points.visible = true;
  }

  update(dt: number) {
    if (!this.points.visible) return;
    this.alive -= dt;
    this.data.forEach((particle, i) => {
      if (particle.life <= 0) {
        this.color.setW(i, 0);
        return;
      }
      particle.life -= dt;
      particle.velocity.y -= particle.gravity * dt;
      particle.velocity.multiplyScalar(1 - dt * 1.8);
      this.position.setXYZ(
        i,
        this.position.getX(i) + particle.velocity.x * dt,
        this.position.getY(i) + particle.velocity.y * dt,
        this.position.getZ(i) + particle.velocity.z * dt,
      );
      const fade = Math.max(0, particle.life / particle.max);
      this.color.setXYZW(i, particle.color.r * 2, particle.color.g * 2, particle.color.b * 2, fade);
    });
    this.position.needsUpdate = true;
    this.color.needsUpdate = true;
    if (this.alive <= 0) this.points.visible = false;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
