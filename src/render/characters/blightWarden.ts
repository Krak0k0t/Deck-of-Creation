/** The test enemy: a hunched creature of blighted wood and thorns. */
import * as THREE from 'three';
import { damp } from '../../game/core/math';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext } from '../context';
import { bakeStatic, merge, part, taperedTube } from '../geometry';
import { createHighlight, highlightPatch } from '../materials';
import { squashStretch, type CharacterState, type CharacterView } from './character';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function createBlightWarden(ctx: BuildContext): CharacterView {
  const highlight = createHighlight();
  const t = ctx.textures;
  const std = (parameters: THREE.MeshStandardMaterialParameters) => ctx.materials.standard(parameters, highlightPatch(highlight));
  const bark = std({ color: '#4d3b34', map: t.bark, normalMap: t.barkNormal, roughness: 0.84, emissive: '#140906' });
  const thorn = std({ color: '#33201b', roughness: 0.46, metalness: 0.22 });
  const moss = std({ color: '#69362d', map: t.leaves, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
  const ember = std({ color: '#4a120a', emissive: '#e0482e', emissiveIntensity: 2.8, roughness: 0.3 });
  const mask = std({ color: '#c4b7a2', roughness: 0.52, map: t.rock, normalMap: t.rockNormal });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const random = createRandom(2024);
  const spike = (length: number, radius: number) => new THREE.ConeGeometry(radius, length, 5).translate(0, length / 2, 0);

  for (const side of [-1, 1]) {
    const leg = [
      taperedTube([v(side * 0.22, 1.1, -0.05), v(side * 0.42, 0.72, 0.12), v(side * 0.34, 0.34, -0.14), v(side * 0.4, 0.02, 0.05)], 0.17, 0.08, 24, 9, 0.45, side + 3),
      taperedTube([v(side * 0.4, 0.06, 0.05), v(side * 0.47, 0.02, 0.3)], 0.07, 0.012, 6, 6),
      taperedTube([v(side * 0.4, 0.06, 0.05), v(side * 0.6, 0.01, 0.12)], 0.06, 0.012, 6, 6),
      taperedTube([v(side * 0.4, 0.06, 0.05), v(side * 0.3, 0.01, 0.26)], 0.05, 0.01, 6, 6),
    ];
    body.add(part(merge(leg), bark));
  }

  const torso = new THREE.Group();
  torso.position.y = 1.08;
  body.add(torso);
  const chest = new THREE.LatheGeometry(
    [
      [0.2, -0.1],
      [0.26, 0.12],
      [0.42, 0.45],
      [0.47, 0.66],
      [0.3, 0.86],
      [0.05, 0.92],
    ].map(([r, y]) => new THREE.Vector2(r!, y!)),
    22,
  );
  const position = chest.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const a = Math.atan2(x, z) + y * 0.9;
    const r = Math.hypot(x, z) * (1 + Math.sin(a * 9) * 0.09);
    const original = Math.atan2(x, z);
    position.setXYZ(i, Math.sin(original) * r, y, Math.cos(original) * r * 0.72 + Math.max(0, y) * 0.22);
  }
  chest.computeVertexNormals();
  torso.add(part(chest, bark));
  torso.add(part(new THREE.OctahedronGeometry(0.11), ember, [0, 0.46, 0.42], [0, 0, 0.3], [0.8, 1.3, 0.6]));
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    torso.add(part(taperedTube([v(Math.sin(a) * 0.1, 0.3, 0.4), v(Math.sin(a) * 0.33, 0.45 + Math.cos(i) * 0.1, 0.36), v(Math.sin(a) * 0.34, 0.72, 0.28)], 0.04, 0.012, 10, 6), thorn));
  }
  for (let i = 0; i < 46; i++) {
    const a = random.range(Math.PI * 0.35, Math.PI * 1.65);
    const y = random.range(0.35, 0.82);
    const r = 0.36;
    const thornMesh = part(spike(random.range(0.14, 0.36), 0.035), thorn, [Math.sin(a) * r, y, Math.cos(a) * r * 0.72 + y * 0.18]);
    thornMesh.quaternion.setFromUnitVectors(v(0, 1, 0), v(Math.sin(a), random.range(0.2, 0.9), Math.cos(a)).normalize());
    torso.add(thornMesh);
  }
  for (let i = 0; i < 26; i++) {
    const a = random.range(Math.PI * 0.4, Math.PI * 1.6);
    torso.add(part(new THREE.PlaneGeometry(0.28, 0.28), moss, [Math.sin(a) * 0.44, random.range(0.45, 0.85), Math.cos(a) * 0.34], [random.range(-0.5, 0.5), a, random.range(-1, 1)]));
  }

  const head = new THREE.Group();
  head.position.set(0, 0.88, 0.3);
  torso.add(head);
  const skull = new THREE.SphereGeometry(0.2, 18, 14).scale(0.95, 1.05, 0.9);
  head.add(part(skull, bark, [0, 0.04, -0.04]));
  const face = new THREE.SphereGeometry(0.17, 18, 14, 0, Math.PI, 0, Math.PI);
  head.add(part(face, mask, [0, 0.01, 0.04], [0, 0, 0], [0.92, 1.18, 0.7]));
  head.add(part(new THREE.ConeGeometry(0.06, 0.2, 6), mask, [0, -0.14, 0.12], [Math.PI, 0, 0]));
  for (const side of [-1, 1]) {
    head.add(part(new THREE.SphereGeometry(0.038, 10, 8), ember, [side * 0.065, 0.045, 0.15], [0, 0, side * 0.5], [1.3, 0.6, 0.8]));
    head.add(part(taperedTube([v(side * 0.1, 0.14, 0), v(side * 0.36, 0.32, -0.05), v(side * 0.42, 0.6, 0.04), v(side * 0.3, 0.78, 0.16)], 0.065, 0.006, 20, 7, 0.5, 4), thorn));
    head.add(part(taperedTube([v(side * 0.34, 0.33, -0.05), v(side * 0.55, 0.42, -0.02), v(side * 0.66, 0.6, -0.06)], 0.035, 0.005, 10, 6), thorn));
    head.add(part(taperedTube([v(side * 0.4, 0.52, 0), v(side * 0.26, 0.66, -0.08), v(side * 0.2, 0.8, -0.06)], 0.025, 0.004, 8, 5), thorn));
  }

  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.44, 0.66, 0.08);
    torso.add(arm);
    arm.add(part(new THREE.SphereGeometry(0.17, 14, 12), bark));
    arm.add(part(taperedTube([v(0, 0, 0), v(side * 0.28, -0.34, -0.06), v(side * 0.3, -0.72, 0.14), v(side * 0.26, -1.05, 0.34)], 0.13, 0.085, 24, 9, 0.5, side + 7), bark));
    for (let claw = -1; claw <= 1; claw++) {
      arm.add(
        part(
          taperedTube([v(side * 0.26, -1.03, 0.33), v(side * 0.26 + claw * 0.1, -1.2, 0.44), v(side * 0.26 + claw * 0.13, -1.4, 0.42)], 0.045, 0.004, 8, 5),
          thorn,
        ),
      );
    }
    for (let i = 0; i < 6; i++) {
      const s = part(spike(random.range(0.12, 0.24), 0.028), thorn, [side * random.range(0.02, 0.3), random.range(-0.75, 0.05), random.range(-0.1, 0.12)]);
      s.quaternion.setFromUnitVectors(v(0, 1, 0), v(side, random.range(-0.2, 0.8), -0.4).normalize());
      arm.add(s);
    }
    return arm;
  });

  for (const group of [body, torso, head, ...arms]) bakeStatic(group);
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  root.scale.setScalar(1.08);

  let landing = 0;
  let turn = 0;
  const local = new THREE.Vector3();
  return {
    root,
    highlight,
    height: 2.9,
    radius: 0.95,
    land() {
      landing = 1;
    },
    applyQuality(profile: QualityProfile) {
      ember.emissiveIntensity = profile.bloom ? 3 : 1.6;
    },
    update({ time, dt, jump, look }: CharacterState) {
      landing = Math.max(0, landing - dt * 4);
      const breath = Math.sin(time * 1.25);
      const [wide, tall] = squashStretch(jump, landing);
      body.scale.set(wide, tall, wide);
      torso.position.y = 1.08 + breath * 0.025;
      torso.rotation.x = 0.16 + breath * 0.025;
      torso.rotation.z = Math.sin(time * 0.53) * 0.035;
      arms[0]!.rotation.x = Math.sin(time * 1.25 + 0.5) * 0.08 - 0.1;
      arms[1]!.rotation.x = Math.sin(time * 1.25 + 1.6) * 0.08 - 0.1;
      let yaw = Math.sin(time * 0.31) * 0.4;
      if (look) {
        local.copy(look);
        root.worldToLocal(local);
        yaw = Math.max(-0.8, Math.min(0.8, Math.atan2(local.x, local.z)));
      }
      turn = damp(turn, yaw, 2.5, dt);
      head.rotation.set(-0.12 + breath * 0.04, turn, 0);
    },
  };
}
