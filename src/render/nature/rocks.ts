/** Weathered boulders with moss on upward faces, instanced per variant. */
import * as THREE from 'three';
import { heightAt, waterLevelAt } from '../../game/arena/heightfield';
import { VISTA_DIRECTION } from '../../game/arena/layout';
import { smoothstep, wrapAngle } from '../../game/core/math';
import { createRandom } from '../../game/core/random';
import type { BuildContext, SceneElement } from '../context';
import { boxProjectUv, displaceRadial, noise3, paintVertices } from '../geometry';

export function createRockGeometry(seed: number, detail = 3) {
  const base = new THREE.IcosahedronGeometry(1, detail);
  base.scale(1.05, 0.78, 0.92);
  displaceRadial(base, 0.34, 1.3, seed);
  const position = base.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y < -0.35) position.setY(i, -0.35 + (y + 0.35) * 0.25);
  }
  const geometry = boxProjectUv(base, 0.6);
  geometry.computeVertexNormals();
  const stone = new THREE.Color('#7b7367');
  const dark = new THREE.Color('#49423a');
  const moss = new THREE.Color('#5c734f');
  const lichen = new THREE.Color('#b0ad90');
  return paintVertices(geometry, (p, n, color) => {
    color.copy(dark).lerp(stone, smoothstep(-0.5, 0.35, p.y));
    const patch = noise3(p.x * 2.4, p.y * 2.4, p.z * 2.4, seed + 3);
    if (n.y > 0.45) color.lerp(moss, smoothstep(0.45, 0.8, n.y + patch * 0.35));
    if (patch > 0.45) color.lerp(lichen, 0.45);
    color.multiplyScalar(1.15 + patch * 0.2);
  });
}

export function rockMaterial(ctx: BuildContext) {
  return ctx.materials.standard({
    vertexColors: true,
    map: ctx.textures.rock,
    normalMap: ctx.textures.rockNormal,
    roughness: 0.86,
    metalness: 0,
  });
}

export function createRocks(ctx: BuildContext): SceneElement {
  const root = new THREE.Group();
  const variants = [createRockGeometry(3), createRockGeometry(8), createRockGeometry(13)];
  const material = rockMaterial(ctx);
  const random = createRandom(909);
  const placements: { x: number; y: number; z: number; scale: number; rotation: number; variant: number }[] = [];

  for (const object of ctx.arena.objects) {
    if (object.kind !== 'rock') continue;
    const scale = object.radius * 1.08;
    placements.push({
      x: object.x,
      z: object.z,
      y: heightAt(object.x, object.z) + scale * 0.2,
      scale,
      rotation: object.rotation,
      variant: random.int(0, 2),
    });
  }
  // Scenery rocks on the valley walls and a few half-sunk stones in the stream.
  for (let i = 0; i < 150; i++) {
    const angle = random.range(0, Math.PI * 2);
    const r = random.range(45, 90);
    const vista = Math.abs(wrapAngle(angle - VISTA_DIRECTION)) < 0.45;
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    if (waterLevelAt(x, z) !== null) continue;
    const scale = random.range(0.6, vista ? 1.4 : 3.2);
    placements.push({ x, z, y: heightAt(x, z) + scale * 0.1, scale, rotation: random.range(0, 6.28), variant: i % 3 });
  }
  for (const [x, z, s] of [
    [-1.6, -0.2, 0.42],
    [0.2, 1.1, 0.36],
    [1.7, -0.9, 0.34],
    [-7.4, -8.6, 0.6],
    [11.5, 16.4, 0.7],
    [-17, -19.5, 0.8],
  ] as const) {
    const water = waterLevelAt(x, z) ?? heightAt(x, z);
    placements.push({ x, z, y: water - s * 0.15, scale: s, rotation: x * 3, variant: Math.abs(Math.round(z)) % 3 });
  }

  const dummy = new THREE.Object3D();
  variants.forEach((geometry, variant) => {
    const list = placements.filter((p) => p.variant === variant);
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotation, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  });
  return { root };
}
