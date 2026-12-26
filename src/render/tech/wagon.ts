/** "Tech" scenery: an abandoned wagon that later chapters can use as cover. */
import * as THREE from 'three';
import { heightAt } from '../../game/arena/heightfield';
import { createRandom } from '../../game/core/random';
import { metalMaterial } from '../architecture/structures';
import type { BuildContext, SceneElement } from '../context';
import { bakeStatic, part, setShadows } from '../geometry';
import { createHighlight, highlightPatch } from '../materials';
import { createVisual, type EntityVisual } from '../visuals';

export function createWagon(ctx: BuildContext): SceneElement & { visuals: EntityVisual[] } {
  const object = ctx.arena.objects.find((o) => o.kind === 'wagon')!;
  const highlight = createHighlight();
  const planks = ctx.materials.standard(
    { color: '#96714e', map: ctx.textures.bark, normalMap: ctx.textures.barkNormal, roughness: 0.86 },
    highlightPatch(highlight),
  );
  const iron = metalMaterial(ctx, '#9a9086', highlight);
  const cloth = ctx.materials.standard(
    { color: '#6e6250', map: ctx.textures.cloth, normalMap: ctx.textures.clothNormal, roughness: 0.95, side: THREE.DoubleSide },
    highlightPatch(highlight),
  );
  const random = createRandom(73);
  const root = new THREE.Group();
  root.position.set(object.x, heightAt(object.x, object.z), object.z);
  root.rotation.y = object.rotation;
  const body = new THREE.Group();
  body.position.y = 0.62;
  body.rotation.z = -0.16;
  root.add(body);

  for (let i = 0; i < 5; i++) {
    body.add(part(new THREE.BoxGeometry(3, 0.09, 0.27), planks, [0, 0, -0.6 + i * 0.3], [0, random.range(-0.01, 0.01), 0]));
  }
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      if (side > 0 && row === 2) continue;
      body.add(part(new THREE.BoxGeometry(3.05 - row * 0.1, 0.16, 0.08), planks, [random.range(-0.05, 0.05), 0.16 + row * 0.19, side * 0.74], [0, 0, random.range(-0.02, 0.02)]));
    }
    for (const x of [-1.4, 0, 1.4]) body.add(part(new THREE.BoxGeometry(0.1, 0.66, 0.1), planks, [x, 0.22, side * 0.79]));
    body.add(part(new THREE.BoxGeometry(3.1, 0.05, 0.02), iron, [0, 0.06, side * 0.8]));
  }
  body.add(part(new THREE.BoxGeometry(0.08, 0.42, 1.5), planks, [-1.5, 0.22, 0]));
  body.add(part(new THREE.CylinderGeometry(0.07, 0.07, 1.9, 8), iron, [0.5, -0.12, 0], [Math.PI / 2, 0, 0]));

  const wheel = () => {
    const group = new THREE.Group();
    group.add(part(new THREE.TorusGeometry(0.62, 0.08, 8, 26), planks));
    group.add(part(new THREE.TorusGeometry(0.71, 0.02, 4, 30), iron));
    group.add(part(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10), planks, [0, 0, 0], [Math.PI / 2, 0, 0]));
    for (let s = 0; s < 8; s++) {
      group.add(part(new THREE.BoxGeometry(0.055, 1.16, 0.055), planks, [0, 0, 0], [0, 0, (s / 8) * Math.PI]));
    }
    return group;
  };
  const standing = wheel();
  standing.position.set(0.55, 0.66, 0.95);
  root.add(standing);
  const fallen = wheel();
  fallen.position.set(0.9, 0.08, -1.55);
  fallen.rotation.set(Math.PI / 2 - 0.12, 0.2, 0.3);
  root.add(fallen);

  body.add(part(new THREE.BoxGeometry(1.9, 0.07, 0.09), planks, [2.2, -0.12, 0.35], [0, -0.06, -0.18]));
  body.add(part(new THREE.BoxGeometry(1.5, 0.07, 0.09), planks, [2.0, -0.12, -0.35], [0, 0.1, -0.2]));
  // Sacks and a torn tarp left behind.
  for (const [x, z, s] of [
    [-0.9, -0.2, 0.34],
    [-0.45, 0.25, 0.28],
  ] as const) {
    body.add(part(new THREE.SphereGeometry(s, 14, 10), cloth, [x, s * 0.7, z], [0, x, 0], [1, 0.8, 0.9]));
  }
  const tarp = new THREE.PlaneGeometry(1.4, 1.7, 10, 10);
  const position = tarp.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    position.setZ(i, Math.sin(x * 4) * 0.06 + Math.cos(y * 3) * 0.08 - (y < -0.35 ? (-0.35 - y) * 0.9 : 0));
  }
  tarp.computeVertexNormals();
  body.add(part(tarp, cloth, [0.55, 0.52, -0.1], [-Math.PI / 2 - 0.1, 0, 0.2]));

  bakeStatic(root);
  setShadows(root, true, true);
  const anchor = new THREE.Vector3(object.x, heightAt(object.x, object.z), object.z);
  return { root, visuals: [createVisual(object.id, anchor, object.radius, 1.7, highlight)] };
}
