/** Instanced grass tufts, chunked for frustum and distance culling. */
import * as THREE from 'three';
import { heightAt, pointDistanceToPath, slopeAt, waterLevelAt } from '../../game/arena/heightfield';
import { ENEMY_SPAWN, PLAYER_SPAWN, TRAILS } from '../../game/arena/layout';
import { fbm, createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';
import { uniformNormalPatch, windPatch } from '../materials';

const CHUNK = 14;
const RADIUS = 52;

export function tuftGeometry(seed: number, blades = 6, height = 0.42) {
  const random = createRandom(seed);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const base = new THREE.Color('#1f3d31');
  const mid = new THREE.Color('#43724a');
  const tip = new THREE.Color('#93c28c');
  for (let b = 0; b < blades; b++) {
    const angle = random.range(0, Math.PI * 2);
    const h = height * random.range(0.65, 1.25);
    const lean = random.range(0.06, 0.2);
    const ox = random.range(-0.14, 0.14);
    const oz = random.range(-0.14, 0.14);
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const start = positions.length / 3;
    const levels: [number, number, THREE.Color][] = [
      [0, 0.03, base],
      [0.55, 0.022, mid],
      [1, 0.001, tip],
    ];
    for (const [t, width, color] of levels) {
      const x = ox + dx * lean * t * t;
      const z = oz + dz * lean * t * t;
      for (const side of [-1, 1]) {
        positions.push(x - dz * width * side, h * t, z + dx * width * side);
        normals.push(dx * 0.25, 0.95, dz * 0.25);
        colors.push(color.r, color.g, color.b);
      }
    }
    for (let level = 0; level < 2; level++) {
      const a = start + level * 2;
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

interface Tuft {
  x: number;
  z: number;
  scale: number;
  rotation: number;
  tint: THREE.Color;
}

function scatter(ctx: BuildContext, count: number) {
  const random = createRandom(4242);
  const tufts: Tuft[] = [];
  const rocks = ctx.arena.objects.filter((o) => ['rock', 'boulder', 'ruin', 'wagon', 'elderOak', 'standingStone'].includes(o.kind));
  for (let attempt = 0; attempt < count * 6 && tufts.length < count; attempt++) {
    const angle = random.range(0, Math.PI * 2);
    const r = Math.sqrt(random.next()) * RADIUS;
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    // Meadows grow in patches.
    const density = fbm(x / 8, z / 8, 17, 3);
    if (random.next() > (density - 0.34) * 3.2) continue;
    const h = heightAt(x, z);
    const level = waterLevelAt(x, z);
    if (level !== null && h < level + 0.14) continue;
    if (rocks.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius * 0.95)) continue;
    let trail = Infinity;
    for (const path of TRAILS) trail = Math.min(trail, pointDistanceToPath({ x, z }, path));
    if (trail < 1.1 + random.next() * 0.6) continue;
    const enemy = Math.hypot(x - ENEMY_SPAWN.x, z - ENEMY_SPAWN.z);
    if (enemy < 10 && random.next() > 0.18) continue;
    if (Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z) < 2.2) continue;
    if (slopeAt(x, z) > 0.8) continue;
    const tint = new THREE.Color().setHSL(random.range(0.27, 0.44), random.range(0.1, 0.35), random.range(0.62, 0.82));
    if (enemy < 12) tint.setHSL(0.06, 0.32, 0.44);
    tufts.push({ x, z, scale: random.range(0.75, 1.3) * (0.7 + density * 0.6), rotation: random.range(0, 6.28), tint });
  }
  return tufts;
}

export function createGrass(ctx: BuildContext): SceneElement {
  const root = new THREE.Group();
  const geometry = tuftGeometry(5);
  const material = ctx.materials.standard(
    { vertexColors: true, roughness: 0.86, metalness: 0, side: THREE.DoubleSide },
    uniformNormalPatch,
    windPatch(ctx.shared, 0.42),
  );
  let chunks: { mesh: THREE.InstancedMesh; x: number; z: number }[] = [];
  let density = -1;

  const rebuild = (count: number) => {
    for (const chunk of chunks) {
      root.remove(chunk.mesh);
      chunk.mesh.dispose();
    }
    chunks = [];
    const buckets = new Map<string, Tuft[]>();
    for (const tuft of scatter(ctx, count)) {
      const key = `${Math.floor(tuft.x / CHUNK)},${Math.floor(tuft.z / CHUNK)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(tuft);
    }
    const dummy = new THREE.Object3D();
    for (const [key, tufts] of buckets) {
      const mesh = new THREE.InstancedMesh(geometry, material, tufts.length);
      tufts.forEach((tuft, i) => {
        dummy.position.set(tuft.x, heightAt(tuft.x, tuft.z) - 0.03, tuft.z);
        dummy.rotation.set(0, tuft.rotation, 0);
        dummy.scale.setScalar(tuft.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, tuft.tint);
      });
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      const [cx, cz] = key.split(',').map(Number) as [number, number];
      chunks.push({ mesh, x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK });
      root.add(mesh);
    }
  };

  const applyQuality = (profile: QualityProfile) => {
    if (profile.grassTufts === density) return;
    density = profile.grassTufts;
    rebuild(density);
  };
  applyQuality(ctx.profile);

  return {
    root,
    applyQuality,
    update(_dt, _time, camera) {
      for (const chunk of chunks) {
        chunk.mesh.visible = Math.hypot(chunk.x - camera.position.x, chunk.z - camera.position.z) < 85;
      }
    },
  };
}
