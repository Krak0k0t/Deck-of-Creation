/** The great oak by the hero camp: roots, bark, canopy and hanging seed lights. */
import * as THREE from 'three';
import { heightAt } from '../../game/arena/heightfield';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';
import { merge, taperedTube } from '../geometry';
import { createHighlight, highlightPatch, occlusionPatch, windPatch } from '../materials';
import { createVisual, type EntityVisual } from '../visuals';
import { createLeafCards } from './trees';

export function createElderOak(ctx: BuildContext): SceneElement & { visuals: EntityVisual[] } {
  const object = ctx.arena.objects.find((o) => o.kind === 'elderOak')!;
  const ground = heightAt(object.x, object.z);
  const root = new THREE.Group();
  root.position.set(object.x, ground, object.z);
  const random = createRandom(1717);
  const highlight = createHighlight();

  const bark = ctx.materials.standard(
    {
      color: '#8c6a50',
      map: ctx.textures.bark,
      normalMap: ctx.textures.barkNormal,
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughness: 0.92,
    },
    highlightPatch(highlight),
    occlusionPatch(ctx.shared),
  );
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const wood: THREE.BufferGeometry[] = [
    taperedTube([v(0, -0.5, 0), v(0.18, 1.4, 0.08), v(-0.1, 3.1, -0.1), v(0.15, 4.6, 0.12)], 1.45, 0.72, 24, 20, 0.42, 4),
  ];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + random.range(-0.25, 0.25);
    const reach = random.range(2.4, 3.6);
    const tip = v(Math.sin(a) * reach, 0, Math.cos(a) * reach);
    tip.y = heightAt(object.x + tip.x, object.z + tip.z) - ground - 0.25;
    wood.push(
      taperedTube([v(Math.sin(a) * 0.7, 1.3, Math.cos(a) * 0.7), v(Math.sin(a) * 1.6, 0.35, Math.cos(a) * 1.6), tip], 0.5, 0.05, 10, 8, 0.45, i),
    );
  }
  const clouds: { center: THREE.Vector3; radius: number; count: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + random.range(-0.3, 0.3);
    const reach = random.range(3.2, 4.6);
    const from = v(0, random.range(3.1, 4.2), 0);
    const end = v(Math.sin(a) * reach, random.range(5.3, 6.6), Math.cos(a) * reach);
    const bend = from.clone().lerp(end, 0.45).add(v(0, random.range(0.5, 1.1), 0));
    wood.push(taperedTube([from, bend, end], 0.42, 0.07, 14, 9, 0.35, i + 11));
    const twig = end.clone().add(v(Math.sin(a + 0.9) * 1.4, 0.5, Math.cos(a + 0.9) * 1.4));
    wood.push(taperedTube([bend, bend.clone().lerp(twig, 0.5).add(v(0, 0.3, 0)), twig], 0.16, 0.03, 8, 6, 0.3, i));
    clouds.push({ center: end.clone().add(v(0, 0.35, 0)), radius: 1.9, count: 70 });
    clouds.push({ center: twig.clone().add(v(0, 0.2, 0)), radius: 1.2, count: 28 });
  }
  clouds.push({ center: v(0, 6.9, 0), radius: 2.6, count: 110 });

  const trunk = new THREE.Mesh(merge(wood), bark);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  root.add(trunk);

  const leafMaterial = ctx.materials.standard(
    {
      map: ctx.textures.leaves,
      color: '#8fc47a',
      emissive: '#0d1d18',
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.78,
    },
    windPatch(ctx.shared, 0.06, false),
    highlightPatch(highlight),
    occlusionPatch(ctx.shared),
  );

  // Hanging seed lanterns glow warmly under the canopy.
  const lanterns = new THREE.Group();
  const glow = ctx.materials.standard({ color: '#ffd9a0', emissive: '#ffb04a', emissiveIntensity: 2.4, roughness: 0.4 });
  const thread = ctx.materials.standard({ color: '#3a3024', roughness: 1 });
  for (let i = 0; i < 9; i++) {
    const a = random.range(0, Math.PI * 2);
    const r = random.range(1.8, 4.2);
    const y = random.range(3.3, 4.6);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), glow);
    drop.scale.set(1, 1.4, 1);
    drop.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    const length = random.range(0.6, 1.3);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, length, 3), thread);
    string.position.set(drop.position.x, y + length / 2, drop.position.z);
    lanterns.add(drop, string);
  }
  root.add(lanterns);

  let leaves: THREE.InstancedMesh | null = null;
  let fraction = -1;
  const applyQuality = (profile: QualityProfile) => {
    lanterns.visible = profile.bloom;
    if (profile.treeCards === fraction) return;
    fraction = profile.treeCards;
    if (leaves) {
      root.remove(leaves);
      leaves.geometry.dispose();
      leaves.dispose();
    }
    const scaled = clouds.map((c) => ({ ...c, count: Math.max(8, Math.round(c.count * fraction)) }));
    const boost = 1 / Math.sqrt(0.25 + fraction * 0.75);
    leaves = createLeafCards(leafMaterial, scaled, 41, [0.85 * boost, 1.35 * boost]);
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    root.add(leaves);
  };
  applyQuality(ctx.profile);

  const visual = createVisual(object.id, new THREE.Vector3(object.x, ground, object.z), object.radius, 4.5, highlight, 1.8);
  return {
    root,
    visuals: [visual],
    applyQuality,
    update(_dt, time) {
      glow.emissiveIntensity = 2.1 + Math.sin(time * 1.7) * 0.4;
    },
  };
}
