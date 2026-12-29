/** Conifers with two levels of detail, birches and dead trees. */
import * as THREE from 'three';
import { heightAt, streamInfo, waterLevelAt } from '../../game/arena/heightfield';
import { VISTA_DIRECTION } from '../../game/arena/layout';
import { lerp, wrapAngle } from '../../game/core/math';
import { createRandom, fbm, type Random } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';
import { merge, paintVertices, taperedTube } from '../geometry';
import { occlusionPatch, windPatch } from '../materials';

const NEAR_LOD = 46;

function pineGeometry(tiers: number, radial: number, seed: number) {
  const random = createRandom(seed);
  const trunk = new THREE.CylinderGeometry(0.11, 0.24, 1.6, 6).translate(0, 0.6, 0);
  paintVertices(trunk, (_p, _n, color) => color.set('#4a3629'));
  const parts: THREE.BufferGeometry[] = [trunk];
  const inner = new THREE.Color('#16312d');
  const outer = new THREE.Color('#3b6a50');
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const radius = lerp(1.45, 0.34, t ** 0.85) * random.range(0.9, 1.1);
    const height = lerp(1.35, 0.95, t);
    const y = 1.0 + t * 3.9;
    const cone = new THREE.ConeGeometry(radius, height, radial, 1, true);
    const position = cone.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < position.count; v++) {
      if (position.getY(v) < 0) {
        const jitter = random.range(0.72, 1.18);
        position.setXYZ(v, position.getX(v) * jitter, position.getY(v) - random.range(0, 0.22), position.getZ(v) * jitter);
      }
    }
    cone.rotateY(random.range(0, 3));
    cone.computeVertexNormals();
    paintVertices(cone, (p, _n, color) => {
      color.copy(inner).lerp(outer, Math.min(1, Math.hypot(p.x, p.z) / radius));
      color.multiplyScalar(0.85 + t * 0.35);
    });
    parts.push(cone.translate(0, y, 0));
  }
  return merge(parts);
}

interface Placement {
  matrix: THREE.Matrix4;
  color: THREE.Color;
  x: number;
  z: number;
}

function placement(x: number, z: number, scale: number, rotation: number, color: THREE.Color): Placement {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, heightAt(x, z) - 0.15, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation),
    new THREE.Vector3(scale, scale * (0.9 + (rotation % 0.3)), scale),
  );
  return { matrix, color, x, z };
}

function outerForest(random: Random, count: number) {
  const result: [number, number, number][] = [];
  for (let attempt = 0; attempt < count * 12 && result.length < count; attempt++) {
    const angle = random.range(0, Math.PI * 2);
    const r = Math.sqrt(random.range(45 ** 2, 118 ** 2));
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    const vista = Math.abs(wrapAngle(angle - VISTA_DIRECTION));
    if (vista < 0.42 && r < 100) continue;
    if (streamInfo(x, z).distance < 4 || waterLevelAt(x, z) !== null) continue;
    if (fbm(x / 13, z / 13, 33, 3) < 0.43) continue;
    const vistaEdge = vista < 0.75 ? 0.7 : 1;
    result.push([x, z, random.range(0.9, 1.9) * vistaEdge]);
  }
  return result;
}

export function createPines(ctx: BuildContext): SceneElement {
  const root = new THREE.Group();
  const material = ctx.materials.standard(
    { vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide },
    windPatch(ctx.shared, 0.0035),
    occlusionPatch(ctx.shared),
  );
  const near = [pineGeometry(8, 13, 1), pineGeometry(7, 12, 2)];
  const far = [pineGeometry(4, 7, 1), pineGeometry(4, 6, 2)];
  let placements: Placement[][] = [[], []];
  let meshes: { near: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = [];
  let density = -1;
  const lastEye = new THREE.Vector3(Infinity, 0, 0);

  const rebuild = (fraction: number) => {
    for (const pair of meshes) {
      for (const mesh of [pair.near, pair.far]) {
        root.remove(mesh);
        mesh.dispose();
      }
    }
    const random = createRandom(555);
    placements = [[], []];
    const tint = () => new THREE.Color().setHSL(random.range(0.36, 0.5), random.range(0.05, 0.3), random.range(0.66, 0.92));
    for (const object of ctx.arena.objects) {
      if (object.kind !== 'pine') continue;
      placements[random.int(0, 1)]!.push(placement(object.x, object.z, object.scale, object.rotation, tint()));
    }
    for (const [x, z, scale] of outerForest(random, Math.round(520 * fraction))) {
      placements[random.int(0, 1)]!.push(placement(x, z, scale, random.range(0, 6.28), tint()));
    }
    meshes = placements.map((list, variant) => {
      const make = (geometry: THREE.BufferGeometry, shadows: boolean) => {
        const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
        mesh.frustumCulled = false;
        mesh.castShadow = shadows;
        mesh.receiveShadow = true;
        mesh.count = 0;
        root.add(mesh);
        return mesh;
      };
      return { near: make(near[variant]!, true), far: make(far[variant]!, false) };
    });
    lastEye.x = Infinity;
  };

  const assignLod = (eye: THREE.Vector3) => {
    meshes.forEach((pair, variant) => {
      let n = 0;
      let f = 0;
      for (const item of placements[variant]!) {
        const close = Math.hypot(item.x - eye.x, item.z - eye.z) < NEAR_LOD;
        const mesh = close ? pair.near : pair.far;
        const index = close ? n++ : f++;
        mesh.setMatrixAt(index, item.matrix);
        mesh.setColorAt(index, item.color);
      }
      for (const [mesh, count] of [
        [pair.near, n],
        [pair.far, f],
      ] as const) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    });
  };

  const applyQuality = (profile: QualityProfile) => {
    if (profile.treeCards === density) return;
    density = profile.treeCards;
    rebuild(density);
  };
  applyQuality(ctx.profile);

  return {
    root,
    applyQuality,
    update(_dt, _time, camera) {
      if (lastEye.distanceTo(camera.position) < 3) return;
      lastEye.copy(camera.position);
      assignLod(camera.position);
    },
  };
}

/** Alpha-tested leaf cards scattered over ellipsoidal clouds. */
export function createLeafCards(
  material: THREE.Material,
  clouds: { center: THREE.Vector3; radius: number; count: number }[],
  seed: number,
  size: [number, number],
) {
  const random = createRandom(seed);
  const total = clouds.reduce((sum, cloud) => sum + cloud.count, 0);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, total);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let index = 0;
  for (const cloud of clouds) {
    for (let i = 0; i < cloud.count; i++) {
      const direction = new THREE.Vector3(random.range(-1, 1), random.range(-0.7, 1), random.range(-1, 1)).normalize();
      const r = cloud.radius * Math.pow(random.next(), 0.4);
      dummy.position.copy(cloud.center).addScaledVector(direction, r);
      dummy.position.y = cloud.center.y + (dummy.position.y - cloud.center.y) * 0.7;
      dummy.lookAt(dummy.position.clone().add(direction).add(new THREE.Vector3(0, 0.7, 0)));
      dummy.rotateZ(random.range(0, Math.PI * 2));
      dummy.scale.setScalar(random.range(size[0], size[1]));
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      const height = (dummy.position.y - cloud.center.y) / cloud.radius;
      mesh.setColorAt(index, color.setHSL(random.range(0.24, 0.42), 0.2, 0.66 + height * 0.18));
      index++;
    }
  }
  mesh.computeBoundingSphere();
  return mesh;
}

export function barkMaterial(ctx: BuildContext, color = '#9a7658') {
  return ctx.materials.standard({
    color,
    map: ctx.textures.bark,
    normalMap: ctx.textures.barkNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.93,
    metalness: 0,
  });
}

export function createBirches(ctx: BuildContext): SceneElement {
  const root = new THREE.Group();
  const trees = ctx.arena.objects.filter((o) => o.kind === 'birch');
  const bark = ctx.materials.standard(
    { vertexColors: true, map: ctx.textures.bark, roughness: 0.75 },
    occlusionPatch(ctx.shared),
  );
  const leafMaterial = ctx.materials.standard(
    {
      map: ctx.textures.leaves,
      color: '#bfe39a',
      emissive: '#10201a',
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.75,
    },
    windPatch(ctx.shared, 0.05, false),
    occlusionPatch(ctx.shared),
  );
  const trunks: THREE.BufferGeometry[] = [];
  const clouds: { center: THREE.Vector3; radius: number; count: number }[] = [];
  const random = createRandom(31);
  for (const tree of trees) {
    const base = new THREE.Vector3(tree.x, heightAt(tree.x, tree.z) - 0.2, tree.z);
    const lean = new THREE.Vector3(random.range(-0.5, 0.5), 0, random.range(-0.5, 0.5));
    const top = base.clone().add(new THREE.Vector3(lean.x, 5.2 * tree.scale, lean.z));
    const middle = base.clone().lerp(top, 0.5).add(new THREE.Vector3(-lean.z * 0.25, 0, lean.x * 0.25));
    trunks.push(taperedTube([base, middle, top], 0.2 * tree.scale, 0.05, 14, 8, 0.15, 3));
    for (let b = 0; b < 3; b++) {
      const t = 0.55 + b * 0.13;
      const from = base.clone().lerp(top, t);
      const angle = random.range(0, Math.PI * 2);
      const to = from.clone().add(new THREE.Vector3(Math.sin(angle) * 1.3, 0.8, Math.cos(angle) * 1.3));
      trunks.push(taperedTube([from, from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 0.25, 0)), to], 0.07, 0.02, 6, 5));
      clouds.push({ center: to.clone().add(new THREE.Vector3(0, 0.15, 0)), radius: 1.05, count: 18 });
    }
    clouds.push({ center: top.clone().add(new THREE.Vector3(0, 0.3, 0)), radius: 1.45, count: 34 });
  }
  if (trunks.length) {
    const geometry = paintVertices(merge(trunks), (p, _n, color) => {
      const mark = fbm(p.x * 2 + p.z * 2, p.y * 9, 45, 2);
      color.set(mark > 0.62 ? '#33302f' : '#d8d2c6').multiplyScalar(1.3);
    });
    const mesh = new THREE.Mesh(geometry, bark);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  let leaves: THREE.InstancedMesh | null = null;
  let fraction = -1;
  const applyQuality = (profile: QualityProfile) => {
    if (profile.treeCards === fraction) return;
    fraction = profile.treeCards;
    if (leaves) {
      root.remove(leaves);
      leaves.geometry.dispose();
      leaves.dispose();
    }
    const scaled = clouds.map((c) => ({ ...c, count: Math.max(6, Math.round(c.count * fraction)) }));
    leaves = createLeafCards(leafMaterial, scaled, 71, [0.75 / Math.sqrt(fraction + 0.2), 1.2 / Math.sqrt(fraction + 0.2)]);
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    root.add(leaves);
  };
  applyQuality(ctx.profile);
  return { root, applyQuality };
}

export function createDeadTrees(ctx: BuildContext): SceneElement {
  const random = createRandom(66);
  const parts: THREE.BufferGeometry[] = [];
  for (const tree of ctx.arena.objects) {
    if (tree.kind !== 'deadTree') continue;
    const base = new THREE.Vector3(tree.x, heightAt(tree.x, tree.z) - 0.3, tree.z);
    const top = base.clone().add(new THREE.Vector3(random.range(-0.8, 0.8), 4.4, random.range(-0.8, 0.8)));
    const middle = base.clone().lerp(top, 0.5).add(new THREE.Vector3(random.range(-0.6, 0.6), 0, random.range(-0.6, 0.6)));
    parts.push(taperedTube([base, middle, top], 0.45, 0.06, 16, 9, 0.55, 8));
    for (let b = 0; b < 5; b++) {
      const t = 0.35 + b * 0.13;
      const from = base.clone().lerp(top, t).lerp(middle, 0.2);
      const angle = random.range(0, Math.PI * 2);
      const reach = random.range(0.8, 2);
      const elbow = from.clone().add(new THREE.Vector3(Math.sin(angle) * reach * 0.6, 0.2, Math.cos(angle) * reach * 0.6));
      const end = elbow.clone().add(new THREE.Vector3(Math.sin(angle + 0.7) * reach * 0.5, reach * 0.6, Math.cos(angle + 0.7) * reach * 0.5));
      parts.push(taperedTube([from, elbow, end], 0.13, 0.012, 8, 5, 0.4, b));
    }
  }
  const root = new THREE.Group();
  if (parts.length) {
    const mesh = new THREE.Mesh(merge(parts), barkMaterial(ctx, '#54473e'));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return { root };
}
