/**
 * Organic points of interest instead of portals: glowcaps, dewleaf, the moon
 * spring, spawn sites and creature position markers.
 */
import * as THREE from 'three';
import { heightAt, normalAt } from '../../game/arena/heightfield';
import { ENEMY_SPAWN, PLAYER_SPAWN, POND, POSITION_MARKERS, type ArenaObject, type MarkerSide } from '../../game/arena/layout';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';
import { merge, part, taperedTube } from '../geometry';
import { createHighlight, highlightPatch } from '../materials';
import { createVisual, type EntityVisual } from '../visuals';

type Built = SceneElement & { visuals: EntityVisual[] };

const groundAt = (x: number, z: number) => new THREE.Vector3(x, heightAt(x, z), z);
const find = (ctx: BuildContext, kind: ArenaObject['kind']) => ctx.arena.objects.filter((o) => o.kind === kind);

function alignToGround(object: THREE.Object3D, x: number, z: number) {
  const [nx, ny, nz] = normalAt(x, z);
  object.position.set(x, heightAt(x, z), z);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz));
}

export function createMushrooms(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const visuals: EntityVisual[] = [];
  const materials: THREE.MeshPhysicalMaterial[] = [];
  const lights: THREE.PointLight[] = [];
  const breathing: THREE.Group[] = [];
  const stemProfile = [new THREE.Vector2(0.085, 0), new THREE.Vector2(0.06, 0.12), new THREE.Vector2(0.045, 0.4), new THREE.Vector2(0.055, 0.5)];
  const capProfile = [
    new THREE.Vector2(0.001, 0.62),
    new THREE.Vector2(0.11, 0.6),
    new THREE.Vector2(0.2, 0.54),
    new THREE.Vector2(0.24, 0.47),
    new THREE.Vector2(0.21, 0.455),
    new THREE.Vector2(0.06, 0.49),
  ];
  for (const object of find(ctx, 'mushrooms')) {
    const highlight = createHighlight();
    const cap = ctx.materials.physical(
      { color: '#4ea99e', emissive: '#287a71', emissiveIntensity: 1.15, roughness: 0.3, clearcoat: 0.7, ior: 1.35, thickness: 0.15 },
      highlightPatch(highlight),
    );
    const stem = ctx.materials.physical(
      { color: '#dce6dc', emissive: '#245852', emissiveIntensity: 0.55, roughness: 0.45, ior: 1.3, thickness: 0.1 },
      highlightPatch(highlight),
    );
    const gill = ctx.materials.standard({ color: '#102624', emissive: '#8cc9c0', emissiveIntensity: 1.65 }, highlightPatch(highlight));
    materials.push(cap, stem);
    const anchor = groundAt(object.x, object.z);
    const cluster = new THREE.Group();
    cluster.position.copy(anchor);
    breathing.push(cluster);
    root.add(cluster);
    const random = createRandom(901);
    const caps: THREE.BufferGeometry[] = [];
    const stems: THREE.BufferGeometry[] = [];
    const gills: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 11; i++) {
      const a = random.range(0, Math.PI * 2);
      const r = i < 2 ? random.range(0, 0.35) : random.range(0.35, object.radius);
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      const s = i < 2 ? random.range(1.6, 2.1) : random.range(0.45, 1.05);
      const y = heightAt(object.x + x, object.z + z) - 0.04;
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y - anchor.y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(random.range(-0.18, 0.18), a, random.range(-0.18, 0.18))),
        new THREE.Vector3(s, s, s),
      );
      stems.push(new THREE.LatheGeometry(stemProfile, 10).applyMatrix4(matrix));
      caps.push(new THREE.LatheGeometry(capProfile, 16).applyMatrix4(matrix));
      gills.push(new THREE.RingGeometry(0.055, 0.2, 16).rotateX(Math.PI / 2).translate(0, 0.475, 0).applyMatrix4(matrix));
    }
    for (const [geometries, material] of [
      [caps, cap],
      [stems, stem],
      [gills, gill],
    ] as const) {
      const mesh = new THREE.Mesh(merge(geometries), material);
      mesh.castShadow = true;
      cluster.add(mesh);
    }
    const light = new THREE.PointLight('#64b8ad', 7, 8, 1.6);
    light.position.copy(anchor).add(new THREE.Vector3(0, 1.3, 0));
    lights.push(light);
    root.add(light);
    visuals.push(createVisual(object.id, anchor, object.radius, 1.4, highlight));
  }
  const applyQuality = (profile: QualityProfile) => {
    for (const material of materials) {
      const transmission = profile.transmission ? 0.5 : 0;
      if (material.transmission !== transmission) {
        material.transmission = transmission;
        material.needsUpdate = true;
      }
    }
    for (const light of lights) light.visible = profile.magicLights;
  };
  applyQuality(ctx.profile);
  return {
    root,
    visuals,
    applyQuality,
    update(_dt, time) {
      materials.forEach((m, i) => (m.emissiveIntensity = (i % 2 ? 0.45 : 1) + Math.sin(time * 1.3 + i) * 0.25));
      for (const light of lights) light.intensity = 6 + Math.sin(time * 1.3) * 1.5;
      breathing.forEach((cluster, i) => (cluster.scale.y = 1 + Math.sin(time * 1.3 + i * 1.7) * 0.035));
    },
  };
}

export function createDewPlant(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const visuals: EntityVisual[] = [];
  const drops: THREE.MeshPhysicalMaterial[] = [];
  const lights: THREE.PointLight[] = [];
  const breathing: THREE.Group[] = [];
  for (const object of find(ctx, 'dewPlant')) {
    const highlight = createHighlight();
    const leaf = ctx.materials.standard(
      { map: ctx.textures.leafVeins, side: THREE.DoubleSide, roughness: 0.55, emissive: '#0c1f18' },
      highlightPatch(highlight),
    );
    const dew = ctx.materials.physical(
      {
        color: '#d4ece9',
        emissive: '#64b2ab',
        emissiveIntensity: 1.1,
        roughness: 0.02,
        metalness: 0,
        clearcoat: 1,
        ior: 1.33,
        thickness: 0.2,
        transparent: true,
        opacity: 0.85,
      },
      highlightPatch(highlight),
    );
    drops.push(dew);
    const anchor = groundAt(object.x, object.z);
    const group = new THREE.Group();
    group.position.copy(anchor);
    const random = createRandom(317);
    const leaves: THREE.BufferGeometry[] = [];
    const beads: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + random.range(-0.2, 0.2);
      const length = random.range(0.9, 1.35);
      const geometry = new THREE.PlaneGeometry(0.46, length, 6, 10).translate(0, length / 2, 0);
      const position = geometry.attributes.position as THREE.BufferAttribute;
      const lift = random.range(0.55, 0.85);
      for (let v = 0; v < position.count; v++) {
        const x = position.getX(v);
        const t = position.getY(v) / length;
        const width = Math.sin(Math.PI * Math.min(0.98, t * 0.9 + 0.08));
        // Curve the blade: rise, arch outward, droop at the tip; cup across.
        position.setXYZ(v, x * width, lift * Math.sin(t * Math.PI * 0.72) + Math.abs(x) * 0.25 * width, t * length * 0.75);
      }
      geometry.rotateY(a);
      geometry.computeVertexNormals();
      leaves.push(geometry);
      const t = random.range(0.45, 0.8);
      const bead = new THREE.Vector3(0, lift * Math.sin(t * Math.PI * 0.72) + 0.05, t * length * 0.75).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      beads.push(new THREE.SphereGeometry(random.range(0.035, 0.065), 14, 10).translate(bead.x, bead.y, bead.z));
    }
    beads.push(new THREE.SphereGeometry(0.11, 18, 14).translate(0, 0.62, 0));
    group.add(part(merge(leaves), leaf), part(merge(beads), dew));
    group.add(part(taperedTube([new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.04, 0.3, 0), new THREE.Vector3(0, 0.54, 0)], 0.06, 0.03, 8, 6), leaf));
    group.children.forEach((child) => (child.castShadow = true));
    breathing.push(group);
    root.add(group);
    const light = new THREE.PointLight('#8dc4be', 3.5, 6, 1.6);
    light.position.copy(anchor).add(new THREE.Vector3(0, 1.1, 0));
    lights.push(light);
    root.add(light);
    visuals.push(createVisual(object.id, anchor, object.radius, 1.1, highlight));
  }
  const applyQuality = (profile: QualityProfile) => {
    for (const material of drops) {
      material.transmission = profile.transmission ? 0.9 : 0;
      material.needsUpdate = true;
    }
    for (const light of lights) light.visible = profile.magicLights;
  };
  applyQuality(ctx.profile);
  return {
    root,
    visuals,
    applyQuality,
    update(_dt, time) {
      drops.forEach((m) => (m.emissiveIntensity = 0.9 + Math.sin(time * 2) * 0.35));
      breathing.forEach((group, i) => (group.scale.y = 1 + Math.sin(time * 0.9 + i) * 0.035));
    },
  };
}

export function createMoonSpring(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const object = find(ctx, 'moonSpring')[0]!;
  const highlight = createHighlight();
  const pad = ctx.materials.standard({ color: '#2f6448', roughness: 0.5, side: THREE.DoubleSide }, highlightPatch(highlight));
  const petal = ctx.materials.standard(
    { color: '#e6ece4', emissive: '#79b0a6', emissiveIntensity: 0.88, roughness: 0.4, side: THREE.DoubleSide },
    highlightPatch(highlight),
  );
  const heart = ctx.materials.standard({ color: '#e6d39c', emissive: '#d6a952', emissiveIntensity: 1.9 });
  const random = createRandom(515);
  const pads: THREE.BufferGeometry[] = [];
  const petals: THREE.BufferGeometry[] = [];
  const hearts: THREE.BufferGeometry[] = [];
  const water = POND.waterLevel + 0.012;
  for (let i = 0; i < 17; i++) {
    const a = random.range(0, Math.PI * 2);
    const r = random.range(0.6, 4.4);
    const x = POND.x + Math.sin(a) * r;
    const z = POND.z + Math.cos(a) * r;
    if (heightAt(x, z) > water - 0.05) continue;
    const s = random.range(0.22, 0.42);
    pads.push(new THREE.CircleGeometry(s, 16, 0.35, Math.PI * 2 - 0.35).rotateX(-Math.PI / 2).rotateY(a * 3).translate(x, water, z));
    if (i % 3 === 0) {
      for (let p = 0; p < 8; p++) {
        petals.push(
          new THREE.CircleGeometry(0.11, 6)
            .scale(0.45, 1.2, 1)
            .translate(0, 0.11, 0)
            .rotateX(-0.9 - (p % 2) * 0.35)
            .rotateY((p / 8) * Math.PI * 2)
            .translate(x, water + 0.02, z),
        );
      }
      hearts.push(new THREE.SphereGeometry(0.035, 8, 6).translate(x, water + 0.08, z));
    }
  }
  for (const [geometries, material] of [
    [pads, pad],
    [petals, petal],
    [hearts, heart],
  ] as const) {
    if (geometries.length) root.add(new THREE.Mesh(merge(geometries), material));
  }
  const anchor = new THREE.Vector3(POND.x, POND.waterLevel, POND.z);
  const light = new THREE.PointLight('#8fc0b6', 6, 10, 1.6);
  light.position.copy(anchor).add(new THREE.Vector3(0, 1.4, 0));
  root.add(light);
  const applyQuality = (profile: QualityProfile) => {
    light.visible = profile.magicLights;
  };
  applyQuality(ctx.profile);
  const visual = createVisual(object.id, anchor, 4.8, 0.3, highlight);
  return { root, visuals: [visual], applyQuality };
}

const MARKER_COLORS: Record<MarkerSide, string> = { player: '#72b5a8', enemy: '#cc604c', neutral: '#cfb77e' };

export function createMarkers(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const visuals: EntityVisual[] = [];
  const glows: THREE.MeshStandardMaterial[] = [];
  const random = createRandom(88);
  for (const marker of POSITION_MARKERS) {
    const highlight = createHighlight();
    const stone = ctx.materials.standard(
      { color: '#877d70', map: ctx.textures.rock, normalMap: ctx.textures.rockNormal, roughness: 0.82 },
      highlightPatch(highlight),
    );
    const glow = ctx.materials.standard(
      { color: '#101418', emissive: MARKER_COLORS[marker.side], emissiveIntensity: 1.3, roughness: 0.4 },
      highlightPatch(highlight),
    );
    glows.push(glow);
    const slab = new THREE.CylinderGeometry(0.72, 0.82, 0.14, 11);
    const position = slab.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const k = 1 + Math.sin(Math.atan2(z, x) * 3 + visuals.length) * 0.08;
      position.setXYZ(i, x * k, position.getY(i), z * k);
    }
    slab.computeVertexNormals();
    const leaves: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + random.range(-0.1, 0.1);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.08);
      shape.quadraticCurveTo(0.16, 0.24, 0, 0.5);
      shape.quadraticCurveTo(-0.16, 0.24, 0, 0.08);
      leaves.push(new THREE.ShapeGeometry(shape, 8).rotateX(-Math.PI / 2).rotateY(a).translate(0, 0.076, 0));
    }
    const bead = new THREE.SphereGeometry(0.07, 10, 8).scale(1, 0.6, 1).translate(0, 0.08, 0);
    const group = new THREE.Group();
    alignToGround(group, marker.x, marker.z);
    const slabMesh = part(slab, stone);
    slabMesh.receiveShadow = true;
    group.add(slabMesh, part(merge([...leaves, bead]), glow));
    root.add(group);
    visuals.push(createVisual(marker.id, groundAt(marker.x, marker.z), 0.9, 0.3, highlight));
  }
  return {
    root,
    visuals,
    applyQuality(profile) {
      for (const glow of glows) glow.userData.base = profile.bloom ? 1.6 : 0.9;
    },
    update(_dt, time) {
      glows.forEach((glow, i) => (glow.emissiveIntensity = (glow.userData.base ?? 1.2) * (0.75 + Math.sin(time * 1.4 + i) * 0.25)));
    },
  };
}

export function createSpawns(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const random = createRandom(64);

  // Hero spawn: a spiral of small white-gold blossoms.
  const heroHighlight = createHighlight();
  const blossom = ctx.materials.standard(
    { color: '#dfd0a6', emissive: '#d9b56c', emissiveIntensity: 0.45, side: THREE.DoubleSide, roughness: 0.5 },
    highlightPatch(heroHighlight),
  );
  const petals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const a = t * Math.PI * 5.5;
    const r = 0.35 + t * 1.35;
    const x = PLAYER_SPAWN.x + Math.sin(a) * r + random.range(-0.08, 0.08);
    const z = PLAYER_SPAWN.z + Math.cos(a) * r + random.range(-0.08, 0.08);
    const s = random.range(0.045, 0.075);
    for (let p = 0; p < 5; p++) {
      petals.push(
        new THREE.CircleGeometry(s, 5)
          .scale(0.6, 1.2, 1)
          .translate(0, s, 0)
          .rotateX(-1.2)
          .rotateY((p / 5) * Math.PI * 2 + i)
          .translate(x, heightAt(x, z) + 0.05, z),
      );
    }
  }
  root.add(new THREE.Mesh(merge(petals), blossom));

  // Enemy spawn: split black stone with crimson embers.
  const enemyHighlight = createHighlight();
  const slate = ctx.materials.standard(
    { color: '#38302c', map: ctx.textures.rock, normalMap: ctx.textures.rockNormal, roughness: 0.62 },
    highlightPatch(enemyHighlight),
  );
  const ember = ctx.materials.standard({ color: '#240b08', emissive: '#cc4832', emissiveIntensity: 1.75 }, highlightPatch(enemyHighlight));
  const shards: THREE.BufferGeometry[] = [];
  const cracks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = 1.05 + random.range(-0.15, 0.15);
    const x = ENEMY_SPAWN.x + Math.sin(a) * r;
    const z = ENEMY_SPAWN.z + Math.cos(a) * r;
    shards.push(
      new THREE.ConeGeometry(random.range(0.12, 0.22), random.range(0.35, 0.75), 5)
        .rotateX(Math.cos(a) * 0.45)
        .rotateZ(-Math.sin(a) * 0.45)
        .translate(x, heightAt(x, z) + 0.12, z),
    );
    const points = [0.15, 0.6, 1.05].map((k) => {
      const wx = ENEMY_SPAWN.x + Math.sin(a + 0.35 + random.range(-0.2, 0.2)) * r * k;
      const wz = ENEMY_SPAWN.z + Math.cos(a + 0.35 + random.range(-0.2, 0.2)) * r * k;
      return new THREE.Vector3(wx, heightAt(wx, wz) + 0.02, wz);
    });
    cracks.push(taperedTube(points, 0.04, 0.012, 8, 4));
  }
  const shardMesh = new THREE.Mesh(merge(shards), slate);
  shardMesh.castShadow = true;
  root.add(shardMesh, new THREE.Mesh(merge(cracks), ember));

  return {
    root,
    visuals: [
      createVisual('spawn-player', groundAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z), 1.7, 0.2, heroHighlight),
      createVisual('spawn-enemy', groundAt(ENEMY_SPAWN.x, ENEMY_SPAWN.z), 1.5, 0.2, enemyHighlight),
    ],
    update(_dt, time) {
      ember.emissiveIntensity = 1.5 + Math.sin(time * 3.1) * 0.6;
    },
  };
}
