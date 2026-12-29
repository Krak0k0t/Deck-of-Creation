import * as THREE from 'three';
import { heightAt, pointDistanceToPath, streamInfo, streamWaterLevel } from '../../game/arena/heightfield';
import { ENEMY_SPAWN, PLAYER_SPAWN, POND, TRAILS, WORLD_HALF_SIZE } from '../../game/arena/layout';
import { clamp, smoothstep } from '../../game/core/math';
import { fbm } from '../../game/core/random';
import type { BuildContext, SceneElement } from '../context';
import { wetPatch } from '../materials';

/** Grid coordinates: ~0.7 m spacing in the play area, coarser toward the edges. */
function axis() {
  const values: number[] = [];
  for (let v = 0; v <= 50; v += 0.7) values.push(v);
  let step = 1;
  while (values[values.length - 1]! < WORLD_HALF_SIZE) {
    step = Math.min(5, step * 1.12);
    values.push(values[values.length - 1]! + step);
  }
  return [...values.slice(1).reverse().map((v) => -v), ...values];
}

const palette = {
  grassDeep: new THREE.Color('#27473a'),
  grass: new THREE.Color('#426646'),
  grassLight: new THREE.Color('#667f55'),
  grassDry: new THREE.Color('#8a7b4f'),
  forest: new THREE.Color('#1a3027'),
  dirt: new THREE.Color('#7f644b'),
  dirtDark: new THREE.Color('#534235'),
  camp: new THREE.Color('#6e5840'),
  rock: new THREE.Color('#6f675d'),
  mud: new THREE.Color('#322b25'),
  sand: new THREE.Color('#786c58'),
  corrupt: new THREE.Color('#4c332b'),
  corruptDark: new THREE.Color('#291c1a'),
};

function surfaceColor(x: number, z: number, h: number, slope: number, color: THREE.Color) {
  const n1 = fbm(x / 9, z / 9, 4, 4);
  const n2 = fbm(x / 2.6, z / 2.6, 6, 3);
  color.copy(palette.grassDeep).lerp(palette.grass, smoothstep(0.36, 0.52, n1));
  color.lerp(palette.grassLight, smoothstep(0.55, 0.72, n1));
  color.lerp(palette.grassDry, smoothstep(0.6, 0.76, fbm(x / 15 + 5, z / 15, 8, 3)) * 0.6);

  const r = Math.hypot(x, z);
  color.lerp(palette.forest, smoothstep(42, 56, r) * 0.85);

  const camp = Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z);
  color.lerp(palette.camp, (1 - smoothstep(2.5, 8, camp + (n2 - 0.5) * 4)) * 0.75);

  const enemy = Math.hypot(x - ENEMY_SPAWN.x, z - ENEMY_SPAWN.z);
  const blight = 1 - smoothstep(6, 15, enemy + (n1 - 0.5) * 9);
  color.lerp(n2 > 0.52 ? palette.corruptDark : palette.corrupt, blight);

  let trail = Infinity;
  for (const path of TRAILS) trail = Math.min(trail, pointDistanceToPath({ x, z }, path));
  const worn = 1 - smoothstep(0.55, 1.75, trail + (n2 - 0.5) * 1.5);
  color.lerp(n2 > 0.55 ? palette.dirt : palette.dirtDark, worn * 0.92);

  color.lerp(palette.rock, smoothstep(0.62, 1.05, slope + (n2 - 0.5) * 0.35));

  // Wet mud and sand along the stream and around the pond.
  let water: number | null = null;
  const stream = streamInfo(x, z);
  if (stream.distance < 5) water = streamWaterLevel(stream.progress);
  if (Math.hypot(x - POND.x, z - POND.z) < POND.radius + 2) water = POND.waterLevel;
  let wetness = 0;
  if (water !== null) {
    color.lerp(palette.sand, (1 - smoothstep(water + 0.1, water + 0.45, h)) * 0.7);
    wetness = 1 - smoothstep(water + 0.02, water + 0.28, h);
    color.lerp(palette.mud, wetness);
  }
  color.multiplyScalar(0.86 + n2 * 0.3);
  return wetness;
}

export function createTerrain(ctx: BuildContext): SceneElement {
  const coords = axis();
  const size = coords.length;
  const positions = new Float32Array(size * size * 3);
  const uvs = new Float32Array(size * size * 2);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = coords[column]!;
      const z = coords[row]!;
      const i = row * size + column;
      positions.set([x, heightAt(x, z), z], i * 3);
      uvs.set([x / 4.5, -z / 4.5], i * 2);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < size - 1; row++) {
    for (let column = 0; column < size - 1; column++) {
      const a = row * size + column;
      indices.push(a, a + size, a + 1, a + 1, a + size, a + size + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const normals = geometry.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(size * size * 3);
  const wetness = new Float32Array(size * size);
  const color = new THREE.Color();
  for (let i = 0; i < size * size; i++) {
    const x = positions[i * 3]!;
    const h = positions[i * 3 + 1]!;
    const z = positions[i * 3 + 2]!;
    const ny = clamp(normals.getY(i), 0.05, 1);
    wetness[i] = surfaceColor(x, z, h, Math.sqrt(1 - ny * ny) / ny, color);
    color.multiplyScalar(1.55).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('wetness', new THREE.BufferAttribute(wetness, 1));

  const material = ctx.materials.standard(
    {
      vertexColors: true,
      map: ctx.textures.ground,
      normalMap: ctx.textures.groundNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.93,
      metalness: 0,
    },
    wetPatch,
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return { root: mesh };
}
