/** Ruined wall, rune stones, torches, braziers and the blighted camp. */
import * as THREE from 'three';
import { heightAt } from '../../game/arena/heightfield';
import type { ArenaObject } from '../../game/arena/layout';
import { PLAYER_SPAWN } from '../../game/arena/layout';
import { smoothstep } from '../../game/core/math';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';
import { createFlame, createFlickerLight, updateFlicker, type FlickerLight } from '../effects/fire';
import { boxProjectUv, displaceRadial, merge, noise3, paintVertices, part, taperedTube } from '../geometry';
import { createHighlight, highlightPatch, occlusionPatch, type HighlightUniform } from '../materials';
import { createVisual, type EntityVisual } from '../visuals';

type Built = SceneElement & { visuals: EntityVisual[] };

const groundAt = (object: ArenaObject) => new THREE.Vector3(object.x, heightAt(object.x, object.z), object.z);

export function metalMaterial(ctx: BuildContext, color = '#b9b4a8', highlight?: HighlightUniform) {
  return ctx.materials.standard(
    {
      color,
      map: ctx.textures.rustColor,
      roughnessMap: ctx.textures.rustMetal,
      metalnessMap: ctx.textures.rustMetal,
      metalness: 1,
      roughness: 0.9,
    },
    ...(highlight ? [highlightPatch(highlight)] : []),
  );
}

export function createRuins(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const visuals: EntityVisual[] = [];
  const block = new THREE.BoxGeometry(0.62, 0.36, 0.46, 4, 3, 3);
  displaceRadial(block, 0.045, 5.5, 12);
  const stone = boxProjectUv(block, 0.9);
  stone.computeVertexNormals();
  paintVertices(stone, (p, n, color) => {
    color.set('#847a6c');
    if (n.y > 0.6 && noise3(p.x * 5, p.y * 5, p.z * 5, 4) > 0.05) color.set('#5e7350');
  });
  const dummy = new THREE.Object3D();

  for (const [index, object] of ctx.arena.objects.filter((o) => o.kind === 'ruin').entries()) {
    const random = createRandom(300 + index);
    const highlight = createHighlight();
    const material = ctx.materials.standard(
      { vertexColors: true, map: ctx.textures.rock, normalMap: ctx.textures.rockNormal, roughness: 0.82 },
      highlightPatch(highlight),
    );
    const blocks: THREE.Matrix4[] = [];
    const center = groundAt(object);
    const dir = new THREE.Vector3(Math.cos(object.rotation), 0, -Math.sin(object.rotation));
    for (let column = -3; column <= 3; column++) {
      const rows = Math.max(0, Math.round(random.range(0.4, 4.4) - Math.abs(column) * 0.35));
      for (let row = 0; row < rows; row++) {
        const offset = column * 0.6 + (row % 2) * 0.3;
        const p = center.clone().addScaledVector(dir, offset);
        p.y = heightAt(p.x, p.z) + 0.14 + row * 0.35;
        dummy.position.copy(p);
        dummy.rotation.set(random.range(-0.04, 0.04), object.rotation + random.range(-0.08, 0.08), random.range(-0.04, 0.04));
        dummy.scale.set(random.range(0.9, 1.06), 1, random.range(0.9, 1.08));
        dummy.updateMatrix();
        blocks.push(dummy.matrix.clone());
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = object.x + random.range(-2.2, 2.2);
      const z = object.z + random.range(-1.4, 1.4);
      dummy.position.set(x, heightAt(x, z) + 0.08, z);
      dummy.rotation.set(random.range(-0.5, 0.5), random.range(0, 3), random.range(-0.5, 0.5));
      dummy.scale.setScalar(random.range(0.55, 0.9));
      dummy.updateMatrix();
      blocks.push(dummy.matrix.clone());
    }
    const mesh = new THREE.InstancedMesh(stone, material, blocks.length);
    const tint = new THREE.Color();
    blocks.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.setScalar(random.range(0.78, 1.12)));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    visuals.push(createVisual(object.id, center, object.radius, 1.6, highlight, 1.4));
  }
  return { root, visuals };
}

export function createStandingStones(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const visuals: EntityVisual[] = [];
  const map = ctx.textures.rock.clone();
  const normalMap = ctx.textures.rockNormal.clone();
  const displacementMap = ctx.textures.rock.clone();
  displacementMap.colorSpace = THREE.NoColorSpace;
  for (const texture of [map, normalMap, displacementMap]) texture.repeat.set(3, 2);
  const runeMaterials: THREE.MeshStandardMaterial[] = [];

  for (const [index, object] of ctx.arena.objects.filter((o) => o.kind === 'standingStone').entries()) {
    const random = createRandom(410 + index);
    const height = 3.6 * object.scale;
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const radius = (0.58 - 0.24 * t) * (t > 0.86 ? Math.sqrt(Math.max(0.02, (1 - t) / 0.14)) : 1);
      profile.push(new THREE.Vector2(radius * random.range(0.95, 1.05) * object.scale, t * height - 0.4));
    }
    const geometry = new THREE.LatheGeometry(profile, 32);
    geometry.scale(1.15, 1, 0.72);
    paintVertices(geometry, (p, n, color) => {
      color.set('#948b7c');
      const patch = noise3(p.x * 2, p.y * 1.3, p.z * 2, index + 2);
      if (p.y < 0.35 + patch * 0.6 || n.y > 0.7) color.set('#58704a');
      color.multiplyScalar(1.1 + patch * 0.25);
    });
    const highlight = createHighlight();
    const material = ctx.materials.standard(
      {
        vertexColors: true,
        map,
        normalMap,
        displacementMap,
        displacementScale: 0.14,
        displacementBias: -0.07,
        roughness: 0.84,
      },
      highlightPatch(highlight),
      occlusionPatch(ctx.shared),
    );
    const stone = new THREE.Mesh(geometry, material);
    stone.castShadow = true;
    stone.receiveShadow = true;
    const group = new THREE.Group();
    group.position.copy(groundAt(object));
    // Runes face the hero's side of the valley.
    group.rotation.y = Math.atan2(PLAYER_SPAWN.x - object.x, PLAYER_SPAWN.z - object.z) + object.rotation * 0.2;
    group.rotation.z = random.range(-0.08, 0.08);
    group.add(stone);

    const runeProfile = profile.slice(7, 19).map((p) => new THREE.Vector2(p.x + 0.085, p.y));
    const runeGeometry = new THREE.LatheGeometry(runeProfile, 8, -0.42, 0.84);
    runeGeometry.scale(1.15, 1, 0.72);
    const runeMaterial = ctx.materials.standard({
      color: '#000000',
      emissive: '#e6cb8e',
      emissiveMap: ctx.textures.rune,
      emissiveIntensity: 1.2,
      alphaMap: ctx.textures.rune,
      transparent: true,
      depthWrite: false,
    });
    runeMaterials.push(runeMaterial);
    group.add(new THREE.Mesh(runeGeometry, runeMaterial));
    root.add(group);
    visuals.push(createVisual(object.id, groundAt(object), object.radius, height - 0.4, highlight));
  }
  return {
    root,
    visuals,
    update(_dt, time) {
      runeMaterials.forEach((material, i) => {
        material.emissiveIntensity = 1.05 + Math.sin(time * 0.9 + i * 2) * 0.4;
      });
    },
  };
}

export function createTorches(ctx: BuildContext): SceneElement {
  const root = new THREE.Group();
  const wood = ctx.materials.standard({ color: '#7a5a40', map: ctx.textures.bark, roughness: 0.9 });
  const iron = metalMaterial(ctx);
  const wrap = ctx.materials.standard({ color: '#3b2a20', map: ctx.textures.leather, roughness: 0.95 });
  const lights: FlickerLight[] = [];
  const flames: THREE.Mesh[] = [];
  for (const [index, object] of ctx.arena.objects.filter((o) => o.kind === 'torch').entries()) {
    const group = new THREE.Group();
    group.position.copy(groundAt(object));
    group.add(part(new THREE.CylinderGeometry(0.07, 0.1, 1.9, 8), wood, [0, 0.8, 0], [0, 0, 0.04 * (index - 1)]));
    group.add(part(new THREE.CylinderGeometry(0.12, 0.09, 0.22, 10), wrap, [0, 1.78, 0]));
    group.add(part(new THREE.TorusGeometry(0.15, 0.022, 6, 16), iron, [0, 1.92, 0], [Math.PI / 2, 0, 0]));
    for (let bar = 0; bar < 4; bar++) {
      const a = (bar / 4) * Math.PI * 2;
      group.add(part(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 5), iron, [Math.sin(a) * 0.13, 1.84, Math.cos(a) * 0.13], [Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2]));
    }
    for (const child of group.children) child.castShadow = true;
    const flame = createFlame(ctx.shared.time, '#ff7a1e', 0.42, 0.66, index * 3.7);
    flame.position.y = 1.86;
    const core = createFlame(ctx.shared.time, '#ffb648', 0.24, 0.4, index * 1.3 + 9);
    core.position.y = 1.88;
    group.add(flame, core);
    flames.push(flame, core);
    root.add(group);
    const at = groundAt(object).add(new THREE.Vector3(0, 2.25, 0));
    const light = createFlickerLight('#ff9440', 16, 15, at, index + 1);
    lights.push(light);
    root.add(light.light);
  }
  const applyQuality = (profile: QualityProfile) => {
    for (const item of lights) item.light.visible = profile.torchLights;
  };
  applyQuality(ctx.profile);
  return { root, applyQuality, update: (_dt, time) => updateFlicker(lights, time) };
}

export function createBraziers(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const visuals: EntityVisual[] = [];
  const lights: FlickerLight[] = [];
  const coals = ctx.materials.standard({ color: '#2a0d0a', emissive: '#ff3514', emissiveIntensity: 2.6, roughness: 1 });
  for (const [index, object] of ctx.arena.objects.filter((o) => o.kind === 'brazier').entries()) {
    const highlight = createHighlight();
    const iron = metalMaterial(ctx, '#8d8478', highlight);
    const group = new THREE.Group();
    group.position.copy(groundAt(object));
    const bowlProfile = [
      new THREE.Vector2(0.05, 0.72),
      new THREE.Vector2(0.36, 0.78),
      new THREE.Vector2(0.52, 0.96),
      new THREE.Vector2(0.56, 1.14),
      new THREE.Vector2(0.5, 1.13),
      new THREE.Vector2(0.44, 0.98),
      new THREE.Vector2(0.05, 0.86),
    ];
    group.add(part(new THREE.LatheGeometry(bowlProfile, 24), iron));
    for (let leg = 0; leg < 3; leg++) {
      const a = (leg / 3) * Math.PI * 2;
      const legGeometry = taperedTube(
        [
          new THREE.Vector3(Math.sin(a) * 0.3, 0.86, Math.cos(a) * 0.3),
          new THREE.Vector3(Math.sin(a) * 0.55, 0.42, Math.cos(a) * 0.55),
          new THREE.Vector3(Math.sin(a) * 0.48, -0.05, Math.cos(a) * 0.48),
        ],
        0.055,
        0.04,
        10,
        6,
      );
      group.add(part(legGeometry, iron));
    }
    const embers: THREE.BufferGeometry[] = [];
    const random = createRandom(index + 80);
    for (let i = 0; i < 14; i++) {
      embers.push(
        new THREE.IcosahedronGeometry(random.range(0.07, 0.12), 0).translate(random.range(-0.3, 0.3), random.range(0.96, 1.05), random.range(-0.3, 0.3)),
      );
    }
    group.add(part(merge(embers), coals));
    for (const child of group.children) child.castShadow = true;
    const flame = createFlame(ctx.shared.time, '#ff3a18', 0.85, 1.25, 20 + index * 5);
    flame.position.y = 0.98;
    const core = createFlame(ctx.shared.time, '#ff8a30', 0.45, 0.7, 30 + index);
    core.position.y = 1.0;
    group.add(flame, core);
    root.add(group);
    const light = createFlickerLight('#ff4a22', 18, 15, groundAt(object).add(new THREE.Vector3(0, 1.8, 0)), 40 + index);
    lights.push(light);
    root.add(light.light);
    visuals.push(createVisual(object.id, groundAt(object), object.radius + 0.1, 1.4, highlight));
  }
  const applyQuality = (profile: QualityProfile) => {
    for (const item of lights) item.light.visible = profile.torchLights;
  };
  applyQuality(ctx.profile);
  return {
    root,
    visuals,
    applyQuality,
    update(_dt, time) {
      updateFlicker(lights, time);
      coals.emissiveIntensity = 2.2 + Math.sin(time * 6) * 0.35;
    },
  };
}

export function createBlightCamp(ctx: BuildContext): Built {
  const root = new THREE.Group();
  const visuals: EntityVisual[] = [];
  const eyes = ctx.materials.standard({ color: '#300', emissive: '#ff2a1a', emissiveIntensity: 3 });

  for (const object of ctx.arena.objects.filter((o) => o.kind === 'totem')) {
    const highlight = createHighlight();
    const wood = ctx.materials.standard(
      { color: '#4d3c34', map: ctx.textures.bark, normalMap: ctx.textures.barkNormal, roughness: 0.9 },
      highlightPatch(highlight),
    );
    const bone = ctx.materials.standard({ color: '#c9b8a0', roughness: 0.6 }, highlightPatch(highlight));
    const group = new THREE.Group();
    group.position.copy(groundAt(object));
    group.rotation.y = Math.atan2(PLAYER_SPAWN.x - object.x, PLAYER_SPAWN.z - object.z);
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    group.add(part(taperedTube([v(0, -0.4, 0), v(0.12, 1.2, 0), v(-0.08, 2.3, 0.02), v(0, 3.1, 0)], 0.38, 0.22, 20, 10, 0.5, 2), wood));
    const skull = new THREE.SphereGeometry(0.34, 18, 14).scale(1, 1.12, 0.86);
    group.add(part(skull, bone, [0, 3.2, 0.06]));
    group.add(part(new THREE.BoxGeometry(0.22, 0.18, 0.2), bone, [0, 2.9, 0.18], [0.2, 0, 0]));
    for (const side of [-1, 1]) {
      group.add(part(taperedTube([v(side * 0.2, 3.35, 0), v(side * 0.62, 3.62, 0), v(side * 0.78, 4.12, 0.1)], 0.09, 0.008, 10, 7), bone));
      group.add(part(new THREE.SphereGeometry(0.058, 10, 8), eyes, [side * 0.12, 3.24, 0.33]));
      group.add(part(taperedTube([v(side * 0.1, 2.2, 0), v(side * 0.55, 2.35, 0.05), v(side * 0.72, 1.85, 0.1)], 0.05, 0.02, 8, 5), wood));
      group.add(part(new THREE.PlaneGeometry(0.34, 0.95), ctx.materials.standard({ color: '#5f2d26', map: ctx.textures.cloth, side: THREE.DoubleSide, roughness: 0.9 }), [side * 0.62, 1.55, 0.08], [0, 0, side * 0.08]));
    }
    for (const child of group.children) child.castShadow = true;
    root.add(group);
    visuals.push(createVisual(object.id, groundAt(object), object.radius, 3.8, highlight));
  }

  const spike = new THREE.ConeGeometry(0.035, 0.2, 5).translate(0, 0.1, 0);
  const dummy = new THREE.Object3D();
  for (const [index, object] of ctx.arena.objects.filter((o) => o.kind === 'thorns').entries()) {
    const random = createRandom(520 + index);
    const highlight = createHighlight();
    const vine = ctx.materials.standard(
      { color: '#3f2722', map: ctx.textures.bark, emissive: '#1a0906', roughness: 0.72 },
      highlightPatch(highlight),
    );
    const center = groundAt(object);
    const vines: THREE.BufferGeometry[] = [];
    const spikes: THREE.Matrix4[] = [];
    for (let i = 0; i < 10; i++) {
      const a = random.range(0, Math.PI * 2);
      const start = center.clone().add(new THREE.Vector3(Math.sin(a) * random.range(0, 0.6), -0.2, Math.cos(a) * random.range(0, 0.6)));
      const reach = random.range(0.7, object.radius + 0.5);
      const peak = start.clone().add(new THREE.Vector3(Math.sin(a + 0.6) * reach * 0.6, random.range(0.8, 1.9), Math.cos(a + 0.6) * reach * 0.6));
      const end = center.clone().add(new THREE.Vector3(Math.sin(a + 1.2) * reach, 0, Math.cos(a + 1.2) * reach));
      end.y = heightAt(end.x, end.z) + random.range(-0.1, 0.5);
      const points = [start, peak, end];
      vines.push(taperedTube(points, 0.11, 0.02, 14, 6, 0.4, i));
      const curve = new THREE.CatmullRomCurve3(points);
      for (let s = 0; s < 14; s++) {
        const t = random.range(0.1, 0.95);
        const p = curve.getPointAt(t);
        const tangent = curve.getTangentAt(t);
        const side = new THREE.Vector3(random.range(-1, 1), random.range(-0.3, 1), random.range(-1, 1)).cross(tangent).normalize();
        dummy.position.copy(p).addScaledVector(side, 0.04);
        dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), side);
        dummy.scale.setScalar(random.range(0.8, 1.5) * (1 - t * 0.5));
        dummy.updateMatrix();
        spikes.push(dummy.matrix.clone());
      }
    }
    const vineMesh = new THREE.Mesh(merge(vines), vine);
    vineMesh.castShadow = true;
    const spikeMesh = new THREE.InstancedMesh(spike, vine, spikes.length);
    spikes.forEach((matrix, i) => spikeMesh.setMatrixAt(i, matrix));
    spikeMesh.computeBoundingSphere();
    spikeMesh.castShadow = true;
    root.add(vineMesh, spikeMesh);
    visuals.push(createVisual(object.id, center, object.radius, 1.7, highlight));
  }

  // Cracked ground with crimson veins around the enemy camp.
  const veins = new THREE.Group();
  const veinMaterial = ctx.materials.standard({ color: '#210c09', emissive: '#b8402e', emissiveIntensity: 1.3, roughness: 0.5 });
  const random = createRandom(611);
  const lines: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    let angle = random.range(0, Math.PI * 2);
    let x = 20 + Math.sin(angle) * random.range(0.5, 3);
    let z = -18.5 + Math.cos(angle) * random.range(0.5, 3);
    const points = [new THREE.Vector3(x, heightAt(x, z) + 0.01, z)];
    for (let s = 0; s < 5; s++) {
      angle += random.range(-0.7, 0.7);
      x += Math.sin(angle) * 0.9;
      z += Math.cos(angle) * 0.9;
      points.push(new THREE.Vector3(x, heightAt(x, z) + 0.015, z));
    }
    lines.push(taperedTube(points, 0.035 * smoothstep(0, 16, 22 - i), 0.004, 20, 4));
  }
  veins.add(new THREE.Mesh(merge(lines), veinMaterial));
  root.add(veins);

  return {
    root,
    visuals,
    applyQuality(profile) {
      veinMaterial.emissiveIntensity = profile.bloom ? 1.6 : 0.8;
    },
    update(_dt, time) {
      eyes.emissiveIntensity = 2.6 + Math.sin(time * 2.2) * 0.8;
    },
  };
}
