/** Glowing blossoms, ferns, reeds and pebbles, all instanced. */
import * as THREE from 'three';
import { heightAt, pointDistanceToPath, streamInfo, waterLevelAt } from '../../game/arena/heightfield';
import { POND, STREAM_HALF_WIDTH, TRAILS } from '../../game/arena/layout';
import { createRandom, type Random } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';
import { merge, paintVertices } from '../geometry';
import { uniformNormalPatch, vertexGlowPatch, windPatch } from '../materials';
import { tuftGeometry } from './grass';

interface Spot {
  x: number;
  z: number;
  y: number;
}

function place(random: Random, count: number, sample: () => [number, number], accept: (x: number, z: number) => boolean) {
  const spots: Spot[] = [];
  for (let attempt = 0; attempt < count * 8 && spots.length < count; attempt++) {
    const [x, z] = sample();
    if (accept(x, z)) spots.push({ x, z, y: heightAt(x, z) - 0.02 + random.range(-0.01, 0.01) });
  }
  return spots;
}

function flowerGeometry() {
  const stem = new THREE.CylinderGeometry(0.008, 0.012, 0.26, 4).translate(0, 0.13, 0);
  paintVertices(stem, (_p, _n, color) => color.set('#2c5a34'));
  const petals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const petal = new THREE.CircleGeometry(0.045, 6)
      .scale(0.7, 1.3, 1)
      .translate(0, 0.05, 0)
      .rotateX(-Math.PI / 2 + 0.45)
      .rotateY((i / 5) * Math.PI * 2)
      .translate(0, 0.27, 0);
    petals.push(paintVertices(petal, (_p, _n, color) => color.set('#e8f4ff')));
  }
  const heart = new THREE.SphereGeometry(0.022, 6, 4).translate(0, 0.275, 0);
  paintVertices(heart, (_p, _n, color) => color.set('#fff2c0'));
  return merge([stem, ...petals, heart]);
}

function fernGeometry() {
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const frond = new THREE.PlaneGeometry(0.34, 0.85, 1, 5).translate(0, 0.42, 0);
    const position = frond.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < position.count; v++) {
      const y = position.getY(v);
      const t = y / 0.85;
      position.setZ(v, t * t * 0.55);
      position.setY(v, y * (1 - t * 0.35));
    }
    frond.rotateX(0.28).rotateY((i / 6) * Math.PI * 2 + (i % 2) * 0.3);
    frond.computeVertexNormals();
    fronds.push(frond);
  }
  const geometry = merge(fronds);
  const normals = geometry.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0);
  return geometry;
}

export function createFlora(ctx: BuildContext): SceneElement {
  const root = new THREE.Group();
  const flower = flowerGeometry();
  const fern = fernGeometry();
  const reed = tuftGeometry(12, 7, 1.15);
  const pebble = new THREE.IcosahedronGeometry(1, 0);

  const flowerMaterial = (emissive: string) =>
    ctx.materials.standard(
      { vertexColors: true, emissive, emissiveIntensity: 1.4, roughness: 0.6, side: THREE.DoubleSide },
      vertexGlowPatch,
      windPatch(ctx.shared, 0.5),
    );
  const blue = flowerMaterial('#3ab4ff');
  const gold = flowerMaterial('#ffc867');
  const fernMaterial = ctx.materials.standard(
    { map: ctx.textures.fern, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, color: '#b9d9ae' },
    uniformNormalPatch,
    windPatch(ctx.shared, 0.16),
  );
  const reedMaterial = ctx.materials.standard(
    { vertexColors: true, roughness: 0.8, side: THREE.DoubleSide },
    uniformNormalPatch,
    windPatch(ctx.shared, 0.09),
  );
  const pebbleMaterial = ctx.materials.standard({ color: '#7d7890', map: ctx.textures.rock, roughness: 0.75, flatShading: true });

  let level = -1;
  const meshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();

  const instanced = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    spots: Spot[],
    random: Random,
    scale: [number, number],
    lift = 0,
  ) => {
    if (!spots.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    const color = new THREE.Color();
    spots.forEach((spot, i) => {
      const s = random.range(scale[0], scale[1]);
      dummy.position.set(spot.x, spot.y + lift * s, spot.z);
      dummy.rotation.set(random.range(-0.1, 0.1), random.range(0, Math.PI * 2), random.range(-0.1, 0.1));
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setScalar(random.range(0.75, 1.1)));
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    meshes.push(mesh);
    root.add(mesh);
  };

  const rebuild = (amount: number) => {
    for (const mesh of meshes.splice(0)) {
      root.remove(mesh);
      mesh.dispose();
    }
    if (!amount) return;
    const random = createRandom(777);
    const dry = (x: number, z: number, margin = 0.15) => {
      const water = waterLevelAt(x, z);
      return water === null || heightAt(x, z) > water + margin;
    };
    const trailFree = (x: number, z: number) => TRAILS.every((path) => pointDistanceToPath({ x, z }, path) > 1.3);
    const inArena = (): [number, number] => {
      const a = random.range(0, Math.PI * 2);
      const r = Math.sqrt(random.next()) * 44;
      return [Math.sin(a) * r, Math.cos(a) * r];
    };

    // Flowers gather in small glowing clusters.
    const clusters = Array.from({ length: Math.round(34 * amount) }, inArena);
    for (const [index, [cx, cz]] of clusters.entries()) {
      const spots = place(
        random,
        Math.round(random.range(6, 14)),
        () => [cx + random.range(-1.4, 1.4), cz + random.range(-1.4, 1.4)],
        (x, z) => dry(x, z) && trailFree(x, z),
      );
      instanced(flower, index % 3 ? blue : gold, spots, random, [0.7, 1.25]);
    }

    const trees = ctx.arena.objects.filter((o) => ['pine', 'birch', 'elderOak', 'rock', 'boulder', 'ruin'].includes(o.kind));
    const fernSpots = place(
      random,
      Math.round(240 * amount),
      () => {
        const host = random.pick(trees);
        const a = random.range(0, Math.PI * 2);
        const r = host.radius + random.range(0.15, 1.2);
        return [host.x + Math.sin(a) * r, host.z + Math.cos(a) * r];
      },
      (x, z) => dry(x, z) && trailFree(x, z),
    );
    instanced(fern, fernMaterial, fernSpots, random, [0.55, 1.05]);

    const reedSpots = place(
      random,
      Math.round(200 * amount),
      () => {
        if (random.next() < 0.45) {
          const a = random.range(0, Math.PI * 2);
          const r = POND.radius * random.range(0.66, 0.86);
          return [POND.x + Math.sin(a) * r, POND.z + Math.cos(a) * r];
        }
        return inArena();
      },
      (x, z) => {
        const water = waterLevelAt(x, z);
        if (water === null) return false;
        const depth = water - heightAt(x, z);
        const stream = streamInfo(x, z).distance;
        return depth > -0.12 && depth < 0.18 && (stream > STREAM_HALF_WIDTH * 0.6 || Math.hypot(x - POND.x, z - POND.z) < POND.radius);
      },
    );
    instanced(reed, reedMaterial, reedSpots, random, [0.6, 1.1]);

    const pebbleSpots = place(
      random,
      Math.round(520 * amount),
      inArena,
      (x, z) => {
        const stream = streamInfo(x, z).distance;
        const trail = Math.min(...TRAILS.map((path) => pointDistanceToPath({ x, z }, path)));
        return (stream > 1.5 && stream < 3.6) || (trail > 0.8 && trail < 1.8) || random.next() < 0.05;
      },
    );
    instanced(pebble, pebbleMaterial, pebbleSpots, random, [0.05, 0.16], 0.3);
  };

  const applyQuality = (profile: QualityProfile) => {
    if (profile.flora !== level) {
      level = profile.flora;
      rebuild(level);
    }
    const glow = profile.bloom ? 1.6 : 0.55;
    blue.emissiveIntensity = glow;
    gold.emissiveIntensity = glow;
  };
  applyQuality(ctx.profile);
  return { root, applyQuality };
}
