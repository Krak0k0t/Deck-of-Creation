/** Summoned defender: a compact living-wood sentinel bound by golden veins and a turquoise heart. */
import * as THREE from 'three';
import { damp } from '../../game/core/math';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext } from '../context';
import { bakeStatic, merge, part, taperedTube } from '../geometry';
import { createHighlight, highlightPatch } from '../materials';
import { squashStretch, type CharacterState, type CharacterView } from './character';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function createRootGuardian(ctx: BuildContext): CharacterView {
  const highlight = createHighlight();
  const t = ctx.textures;
  const std = (parameters: THREE.MeshStandardMaterialParameters) => ctx.materials.standard(parameters, highlightPatch(highlight));

  const bark = std({ color: '#4c3e2f', map: t.bark, normalMap: t.barkNormal, roughness: 0.88, emissive: '#0c120d' });
  const barkDark = std({ color: '#33291f', map: t.bark, normalMap: t.barkNormal, roughness: 0.92 });
  const veinGold = std({ color: '#8f6c32', emissive: '#d6ae5d', emissiveIntensity: 1.55, roughness: 0.34, metalness: 0.35 });
  const heartTurquoise = std({ color: '#214d46', emissive: '#6ad0bd', emissiveIntensity: 2.6, roughness: 0.25, metalness: 0.1 });
  const moss = std({ color: '#47683e', map: t.leaves, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const random = createRandom(6104);

  // Four stout root legs gripping the earth for a grounded defender silhouette.
  const legGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const sx = Math.sin(a);
    const sz = Math.cos(a);
    legGeos.push(
      taperedTube(
        [
          v(sx * 0.26, 0.72, sz * 0.22),
          v(sx * 0.44, 0.46, sz * 0.4),
          v(sx * 0.5, 0.2, sz * 0.46),
          v(sx * 0.58, 0.02, sz * 0.52),
        ],
        0.13,
        0.055,
        14,
        8,
        0.35,
        i + 2,
      ),
      taperedTube([v(sx * 0.5, 0.1, sz * 0.46), v(sx * 0.68, 0.015, sz * 0.38)], 0.05, 0.014, 6, 5),
      taperedTube([v(sx * 0.48, 0.1, sz * 0.44), v(sx * 0.38, 0.015, sz * 0.64)], 0.045, 0.012, 6, 5),
    );
  }
  body.add(part(merge(legGeos), barkDark));

  // Broad, low carved-wood torso.
  const torso = new THREE.Group();
  torso.position.y = 0.78;
  body.add(torso);

  const shell = new THREE.LatheGeometry(
    [
      [0.2, -0.14],
      [0.36, 0.04],
      [0.44, 0.24],
      [0.41, 0.44],
      [0.28, 0.58],
      [0.08, 0.64],
    ].map(([r, y]) => new THREE.Vector2(r!, y!)),
    18,
  );
  const pos = shell.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(x, z);
    const flute = 1 + Math.sin(a * 7 + y * 2.2) * 0.08;
    pos.setXYZ(i, x * flute, y, z * flute * 0.86);
  }
  shell.computeVertexNormals();
  torso.add(part(shell, bark));

  // Bark collar plates & crest shoulders.
  for (const side of [-1, 1]) {
    const shoulder = new THREE.SphereGeometry(0.24, 12, 10).scale(1.15, 0.72, 0.95);
    torso.add(part(shoulder, barkDark, [side * 0.36, 0.44, 0.02], [0.1, 0, side * -0.25]));
    torso.add(
      part(
        taperedTube(
          [v(side * 0.22, 0.54, -0.05), v(side * 0.34, 0.72, -0.08), v(side * 0.28, 0.88, 0.02)],
          0.05,
          0.012,
          8,
          6,
        ),
        barkDark,
      ),
    );
  }

  // Golden bark veins curving around the turquoise chest core.
  for (let i = 0; i < 6; i++) {
    const a = -1.15 + i * 0.46;
    const vein = taperedTube(
      [
        v(Math.sin(a) * 0.14, 0.06, 0.34),
        v(Math.sin(a) * 0.36, 0.24 + Math.cos(i) * 0.05, 0.31),
        v(Math.sin(a) * 0.24, 0.48, 0.26),
      ],
      0.022,
      0.008,
      10,
      5,
    );
    torso.add(part(vein, veinGold));
  }
  // Golden rim ring cradling the heart.
  torso.add(part(new THREE.TorusGeometry(0.145, 0.022, 8, 20), veinGold, [0, 0.26, 0.36], [0, 0, 0]));
  // Turquoise glowing chest core.
  const core = part(new THREE.OctahedronGeometry(0.115, 0), heartTurquoise, [0, 0.26, 0.37], [0.2, 0.4, 0.1], [0.9, 1.15, 0.7]);
  torso.add(core);

  // Moss tufts resting across shoulders and back.
  for (let i = 0; i < 16; i++) {
    const a = random.range(0, Math.PI * 2);
    const y = random.range(0.36, 0.56);
    torso.add(
      part(
        new THREE.PlaneGeometry(0.24, 0.22),
        moss,
        [Math.sin(a) * 0.38, y, Math.cos(a) * 0.32],
        [random.range(-0.9, -0.35), a, random.range(-0.5, 0.5)],
      ),
    );
  }

  // Head / carved sentinel helm.
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.1);
  torso.add(head);
  head.add(part(new THREE.SphereGeometry(0.19, 14, 12).scale(1.04, 0.92, 0.92), barkDark, [0, 0.06, 0]));
  // Subtle turquoise eye slits.
  for (const side of [-1, 1]) {
    head.add(part(new THREE.SphereGeometry(0.026, 8, 6), heartTurquoise, [side * 0.065, 0.065, 0.165], [0, 0, 0], [1.2, 0.55, 0.6]));
    head.add(
      part(
        taperedTube([v(side * 0.08, 0.15, 0), v(side * 0.16, 0.28, -0.02), v(side * 0.11, 0.38, 0.04)], 0.028, 0.008, 8, 5),
        bark,
      ),
    );
  }
  head.add(part(new THREE.PlaneGeometry(0.24, 0.2), moss, [0, 0.22, -0.02], [-1.25, 0.2, 0]));

  // Heavy shield-like root arms.
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.44, 0.34, 0.05);
    torso.add(arm);
    arm.add(
      part(
        taperedTube(
          [v(0, 0.02, 0), v(side * 0.18, -0.22, 0.1), v(side * 0.16, -0.52, 0.22)],
          0.11,
          0.135,
          10,
          7,
          0.25,
          side + 5,
        ),
        bark,
      ),
    );
    // Golden knuckle rune band.
    arm.add(part(new THREE.TorusGeometry(0.11, 0.015, 6, 14), veinGold, [side * 0.16, -0.44, 0.2], [Math.PI / 2, 0, 0]));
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

  let landing = 0;
  let turn = 0;
  const local = new THREE.Vector3();

  return {
    root,
    highlight,
    height: 1.55,
    radius: 0.65,
    land() {
      landing = 1;
    },
    applyQuality(profile: QualityProfile) {
      heartTurquoise.emissiveIntensity = profile.bloom ? 2.8 : 1.5;
      veinGold.emissiveIntensity = profile.bloom ? 1.6 : 0.9;
    },
    update({ time, dt, jump, look }: CharacterState) {
      landing = Math.max(0, landing - dt * 4);
      const breath = Math.sin(time * 1.65);
      const [wide, tall] = squashStretch(jump, landing);
      body.scale.set(wide, tall, wide);
      torso.position.y = 0.78 + breath * 0.02;
      torso.rotation.x = 0.05 + breath * 0.018;
      torso.rotation.z = Math.sin(time * 0.72) * 0.025;
      core.rotation.y = time * 0.9;
      arms[0]!.rotation.x = Math.sin(time * 1.65 + 0.4) * 0.06 - 0.12;
      arms[1]!.rotation.x = Math.sin(time * 1.65 + 1.5) * 0.06 - 0.12;
      let yaw = Math.sin(time * 0.42) * 0.24;
      if (look) {
        local.copy(look);
        root.worldToLocal(local);
        yaw = Math.max(-0.75, Math.min(0.75, Math.atan2(local.x, local.z)));
      }
      turn = damp(turn, yaw, 3.2, dt);
      head.rotation.set(breath * 0.025, turn, 0);
    },
  };
}
