/** The Druid: procedural low-poly-stylised hero with a simple rig. */
import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle } from '../../game/core/math';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext } from '../context';
import { bakeStatic, part, taperedTube } from '../geometry';
import { createHighlight, highlightPatch } from '../materials';
import { squashStretch, type CharacterState, type CharacterView } from './character';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (points: [number, number][], segments = 24, start = 0, length = Math.PI * 2) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments, start, length);

function createMaterials(ctx: BuildContext) {
  const highlight = createHighlight();
  const rim = () => highlightPatch(highlight);
  const t = ctx.textures;
  const std = (parameters: THREE.MeshStandardMaterialParameters) => ctx.materials.standard(parameters, rim());
  const phys = (parameters: THREE.MeshPhysicalMaterialParameters) => ctx.materials.physical(parameters, rim());
  const rust = { map: t.rustColor, roughnessMap: t.rustMetal, metalnessMap: t.rustMetal, metalness: 1, roughness: 0.85 };
  return {
    highlight,
    robe: std({ color: '#3a7a5e', map: t.cloth, normalMap: t.clothNormal, roughness: 0.82, side: THREE.DoubleSide }),
    robeDark: std({ color: '#24493a', map: t.cloth, normalMap: t.clothNormal, roughness: 0.9, side: THREE.DoubleSide }),
    trim: std({ color: '#d8ae62', roughness: 0.42, metalness: 0.55 }),
    leather: std({ color: '#8a5c3c', map: t.leather, roughness: 0.62 }),
    boots: std({ color: '#4a3324', map: t.leather, roughness: 0.55 }),
    skin: phys({ color: '#d7a282', roughness: 0.56, sheen: 0.6, sheenColor: new THREE.Color('#ffb89a'), sheenRoughness: 0.5, ior: 1.4, thickness: 0.2 }),
    hair: phys({ color: '#d9cbb2', map: t.hair, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.45, anisotropy: 0.75, anisotropyRotation: Math.PI / 2 }),
    feather: phys({ color: '#f0e6cf', map: t.feather, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, anisotropy: 0.6 }),
    featherDark: phys({ color: '#8fa06a', map: t.feather, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, anisotropy: 0.6 }),
    bone: std({ color: '#e2d2ae', roughness: 0.55 }),
    wood: std({ color: '#96704c', map: t.bark, normalMap: t.barkNormal, roughness: 0.8 }),
    metal: std({ color: '#d9bd8a', ...rust }),
    leaf: std({ color: '#b7e28a', map: t.leaves, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7, emissive: '#122a14' }),
    crystal: phys({ color: '#9affd8', emissive: '#2fe3a0', emissiveIntensity: 2.4, roughness: 0.08, clearcoat: 1, ior: 1.5, thickness: 0.1 }),
    eye: std({ color: '#1f4a36', emissive: '#5dffb4', emissiveIntensity: 1.1 }),
    liquid: phys({ color: '#8ef07a', emissive: '#1f7a2a', emissiveIntensity: 0.6, roughness: 0.04, clearcoat: 1, ior: 1.33, thickness: 0.1, transparent: true, opacity: 0.9 }),
  };
}

function buildHead(m: ReturnType<typeof createMaterials>) {
  const head = new THREE.Group();
  const skull = new THREE.SphereGeometry(0.128, 24, 18);
  const position = skull.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const chin = y < 0 ? 1 - 0.3 * (-y / 0.128) : 1;
    position.setXYZ(i, x * 0.93 * chin, y * 1.08, z * (y < -0.04 ? 0.92 : 1));
  }
  skull.computeVertexNormals();
  head.add(part(skull, m.skin));
  head.add(part(new THREE.ConeGeometry(0.026, 0.07, 10), m.skin, [0, -0.004, 0.128], [-0.35, 0, 0]));
  head.add(part(new THREE.SphereGeometry(0.022, 10, 8), m.skin, [0, -0.028, 0.132]));
  for (const side of [-1, 1]) {
    head.add(part(new THREE.SphereGeometry(0.014, 10, 8), m.eye, [side * 0.043, 0.014, 0.113]));
    head.add(part(new THREE.SphereGeometry(0.02, 10, 8), m.skin, [side * 0.043, 0.028, 0.104], [0, 0, 0], [1.3, 0.6, 0.8]));
    head.add(part(new THREE.BoxGeometry(0.058, 0.016, 0.02), m.hair, [side * 0.047, 0.043, 0.115], [0.2, side * 0.3, side * 0.22]));
    head.add(part(new THREE.SphereGeometry(0.028, 8, 8), m.skin, [side * 0.118, -0.002, 0], [0, 0, side * -0.5], [0.5, 1.2, 0.8]));
    head.add(part(taperedTube([v(side * 0.01, -0.043, 0.128), v(side * 0.055, -0.058, 0.122), v(side * 0.09, -0.11, 0.095)], 0.018, 0.003, 10, 6), m.hair));
  }
  // Layered beard cards flowing from the chin.
  for (const [width, length, z, tilt] of [
    [0.19, 0.22, 0.086, -0.14],
    [0.15, 0.3, 0.1, -0.1],
    [0.1, 0.38, 0.108, -0.06],
  ] as const) {
    const card = new THREE.PlaneGeometry(width, length, 6, 5).translate(0, -length / 2, 0);
    const p = card.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, -((x / width) ** 2) * 0.09);
    }
    card.computeVertexNormals();
    head.add(part(card, m.hair, [0, -0.055, z], [tilt, 0, 0]));
  }
  for (const a of [-2.4, -1.9, 1.9, 2.4, Math.PI, -2.85, 2.85]) {
    const card = new THREE.PlaneGeometry(0.11, 0.3, 2, 4).translate(0, -0.15, 0);
    head.add(part(card, m.hair, [Math.sin(a) * 0.115, 0.04, Math.cos(a) * 0.115], [0.16, a, 0]));
  }
  // Deep hood with a gilded rim.
  const hood = new THREE.SphereGeometry(0.172, 28, 18, Math.PI / 2 + 0.92, Math.PI * 2 - 1.84, 0, 2.3);
  head.add(part(hood, m.robe, [0, 0.022, -0.012], [-0.1, 0, 0], [1.02, 1.1, 1.08]));
  head.add(part(new THREE.ConeGeometry(0.09, 0.22, 12, 1, true), m.robe, [0, 0.09, -0.17], [-1.9, 0, 0]));
  head.add(part(new THREE.TorusGeometry(0.148, 0.011, 6, 40, Math.PI * 1.24), m.trim, [0, 0.014, 0.074], [-0.1, 0, -Math.PI * 0.12], [1, 1.14, 1]));
  head.add(part(new THREE.OctahedronGeometry(0.022, 0), m.crystal, [0, 0.172, 0.09], [0, 0, 0], [0.8, 1.3, 0.6]));

  // Antlers, the Druid's silhouette.
  for (const side of [-1, 1]) {
    const x = side;
    head.add(part(taperedTube([v(x * 0.1, 0.13, -0.03), v(x * 0.21, 0.26, -0.07), v(x * 0.29, 0.39, -0.03), v(x * 0.27, 0.54, 0.05)], 0.028, 0.006, 24, 8, 0.25, 3), m.bone));
    head.add(part(taperedTube([v(x * 0.2, 0.25, -0.065), v(x * 0.17, 0.35, 0.02), v(x * 0.18, 0.42, 0.07)], 0.017, 0.004, 10, 6), m.bone));
    head.add(part(taperedTube([v(x * 0.285, 0.375, -0.035), v(x * 0.37, 0.43, -0.09), v(x * 0.42, 0.52, -0.08)], 0.015, 0.004, 10, 6), m.bone));
    head.add(part(taperedTube([v(x * 0.29, 0.43, -0.01), v(x * 0.35, 0.47, 0.04), v(x * 0.37, 0.53, 0.04)], 0.011, 0.003, 8, 5), m.bone));
    head.add(part(new THREE.PlaneGeometry(0.11, 0.11), m.leaf, [x * 0.2, 0.29, -0.04], [-0.3, x * 0.6, x * 0.5]));
  }
  return head;
}

function buildArm(m: ReturnType<typeof createMaterials>, side: 1 | -1) {
  const shoulder = new THREE.Group();
  shoulder.position.set(side * 0.265, 0.43, 0);
  shoulder.add(part(new THREE.CapsuleGeometry(0.074, 0.2, 6, 12), m.robe, [0, -0.14, 0]));
  const elbow = new THREE.Group();
  elbow.position.y = -0.29;
  shoulder.add(elbow);
  elbow.add(part(new THREE.CapsuleGeometry(0.055, 0.18, 6, 10), m.robeDark, [0, -0.11, 0]));
  elbow.add(part(new THREE.CylinderGeometry(0.066, 0.115, 0.2, 16, 1, true), m.robe, [0, -0.14, 0]));
  elbow.add(part(new THREE.TorusGeometry(0.112, 0.009, 6, 24), m.trim, [0, -0.24, 0], [Math.PI / 2, 0, 0]));
  elbow.add(part(new THREE.CylinderGeometry(0.05, 0.047, 0.08, 10), m.leather, [0, -0.23, 0]));
  elbow.add(part(new THREE.SphereGeometry(0.052, 12, 10), m.skin, [0, -0.305, 0], [0, 0, 0], [0.85, 1.12, 0.75]));
  elbow.add(part(new THREE.CapsuleGeometry(0.016, 0.035, 4, 6), m.skin, [-side * 0.03, -0.3, 0.035], [0.6, 0, side * 0.4]));
  return { shoulder, elbow };
}

function buildStaff(m: ReturnType<typeof createMaterials>) {
  const staff = new THREE.Group();
  staff.add(part(taperedTube([v(0, 0.02, 0), v(0.02, 0.55, 0.012), v(-0.018, 1.12, -0.01), v(0.014, 1.62, 0.004), v(0, 1.84, 0.01)], 0.026, 0.037, 36, 9, 0.6, 9), m.wood));
  staff.add(part(taperedTube([v(0, 1.8, 0.01), v(0.11, 1.93, 0), v(0.09, 2.11, 0), v(-0.05, 2.14, 0), v(-0.11, 2.02, 0), v(-0.05, 1.93, 0)], 0.036, 0.008, 40, 8, 0.4, 5), m.wood));
  staff.add(part(taperedTube([v(0, 1.82, 0.01), v(-0.07, 1.92, 0.03), v(-0.04, 2.0, 0.05)], 0.02, 0.005, 10, 6), m.wood));
  for (const y of [0.18, 1.55, 1.76]) staff.add(part(new THREE.TorusGeometry(0.042, 0.011, 8, 18), m.metal, [0, y, 0.004], [Math.PI / 2, 0, 0]));
  const crystal = part(new THREE.OctahedronGeometry(0.062, 0), m.crystal, [0.005, 2.0, 0], [0, 0.4, 0], [0.8, 1.45, 0.8]);
  crystal.userData.keep = true;
  staff.add(crystal);
  const random = createRandom(12);
  for (let i = 0; i < 9; i++) {
    const a = random.range(0, Math.PI * 2);
    staff.add(
      part(new THREE.PlaneGeometry(0.13, 0.13), m.leaf, [Math.sin(a) * 0.07, random.range(1.7, 1.95), Math.cos(a) * 0.07], [random.range(-1, 1), a, random.range(-1, 1)]),
    );
  }
  return { staff, crystal };
}

export function createDruid(ctx: BuildContext): CharacterView {
  const m = createMaterials(ctx);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hips = new THREE.Group();
  hips.position.y = 0.98;
  body.add(hips);

  const legs = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.11, 0, 0);
    leg.add(part(new THREE.CapsuleGeometry(0.083, 0.3, 4, 10), m.robeDark, [0, -0.24, 0]));
    leg.add(part(new THREE.CapsuleGeometry(0.066, 0.32, 4, 10), m.leather, [0, -0.64, 0]));
    leg.add(part(new THREE.CylinderGeometry(0.085, 0.08, 0.2, 12), m.boots, [0, -0.83, 0]));
    leg.add(part(new THREE.CapsuleGeometry(0.075, 0.13, 6, 12), m.boots, [0, -0.91, 0.05], [Math.PI / 2, 0, 0], [1.1, 1, 0.8]));
    hips.add(leg);
    return leg;
  });

  // Open-fronted robe with a tattered, leaf-like hem.
  const skirt = lathe([[0.19, 0.08], [0.23, -0.1], [0.27, -0.32], [0.31, -0.52], [0.36, -0.68], [0.4, -0.8]], 40, 0.3, Math.PI * 2 - 0.6);
  const skirtPosition = skirt.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < skirtPosition.count; i++) {
    const x = skirtPosition.getX(i);
    const y = skirtPosition.getY(i);
    const z = skirtPosition.getZ(i);
    const angle = Math.atan2(x, z);
    const fold = 1 + Math.sin(angle * 11) * 0.045 * (0.1 - y);
    const hem = y < -0.72 ? Math.abs(Math.sin(angle * 7)) * 0.1 - 0.03 : 0;
    skirtPosition.setXYZ(i, x * fold, y + hem, z * fold * 0.86);
  }
  skirt.computeVertexNormals();
  const skirtGroup = new THREE.Group();
  hips.add(skirtGroup);
  skirtGroup.add(part(skirt, m.robe));
  skirtGroup.add(part(lathe([[0.16, 0.04], [0.22, -0.3], [0.27, -0.62]], 20), m.robeDark, [0, 0, 0], [0, 0, 0], [1, 1, 0.85]));
  skirtGroup.add(part(new THREE.TorusGeometry(0.315, 0.012, 5, 48, Math.PI * 2 - 0.6), m.trim, [0, -0.53, 0], [Math.PI / 2, 0, Math.PI / 2 + 0.3], [1, 0.86, 1]));
  const tabard = new THREE.PlaneGeometry(0.17, 0.62, 2, 8).translate(0, -0.31, 0);
  const tabardPosition = tabard.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tabardPosition.count; i++) tabardPosition.setZ(i, -tabardPosition.getY(i) * 0.18 + 0.02);
  tabard.computeVertexNormals();
  hips.add(part(tabard, m.leather, [0, 0.04, 0.17]));
  hips.add(part(new THREE.PlaneGeometry(0.12, 0.12), m.leaf, [0, -0.3, 0.26], [-0.2, 0, Math.PI / 4]));

  // Belt, buckle, pouch and potion flask.
  hips.add(part(new THREE.TorusGeometry(0.2, 0.033, 10, 32), m.leather, [0, 0.07, 0], [Math.PI / 2, 0, 0], [1.04, 0.86, 1]));
  hips.add(part(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16), m.metal, [0, 0.07, 0.2], [Math.PI / 2, 0, 0]));
  hips.add(part(new THREE.OctahedronGeometry(0.024), m.crystal, [0, 0.07, 0.222], [0, 0, 0], [1, 1, 0.5]));
  hips.add(part(new THREE.BoxGeometry(0.11, 0.13, 0.07), m.leather, [-0.2, -0.02, 0.12], [0, -0.9, 0.1]));
  hips.add(part(new THREE.SphereGeometry(0.052, 14, 12), m.liquid, [0.21, -0.05, 0.11], [0, 0, 0], [1, 1.1, 1]));
  hips.add(part(new THREE.CylinderGeometry(0.018, 0.022, 0.06, 8), m.metal, [0.21, 0.02, 0.11]));

  const torso = new THREE.Group();
  torso.position.y = 1.04;
  body.add(torso);
  torso.add(part(lathe([[0.175, -0.02], [0.19, 0.1], [0.245, 0.27], [0.242, 0.4], [0.18, 0.49], [0.085, 0.55]], 28), m.robe, [0, 0, 0], [0, 0, 0], [1.04, 1, 0.78]));
  torso.add(part(lathe([[0.181, -0.02], [0.197, 0.1], [0.251, 0.27], [0.248, 0.4]], 28, -0.85, 1.7), m.leather, [0, 0, 0], [0, 0, 0], [1.04, 1, 0.8]));
  torso.add(part(new THREE.BoxGeometry(0.05, 0.56, 0.02), m.leather, [0, 0.25, 0.196], [-0.05, 0, 0.66]));
  torso.add(part(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 12), m.metal, [-0.06, 0.33, 0.21], [Math.PI / 2, 0, 0]));
  torso.add(part(new THREE.TorusGeometry(0.1, 0.022, 8, 24), m.trim, [0, 0.52, 0.005], [Math.PI / 2, 0, 0]));
  for (const side of [-1, 1]) {
    torso.add(part(new THREE.SphereGeometry(0.108, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), m.leather, [side * 0.245, 0.43, 0], [0, 0, side * -0.45]));
    torso.add(part(new THREE.SphereGeometry(0.083, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), m.wood, [side * 0.283, 0.475, 0], [0, 0, side * -0.55]));
  }

  // A mantle of owl and moss feathers.
  const random = createRandom(29);
  for (let layer = 0; layer < 2; layer++) {
    const count = layer ? 30 : 22;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + layer * 0.14 + random.range(-0.07, 0.07);
      if (Math.abs(wrapAngle(a)) < (layer ? 0.62 : 0.45)) continue;
      const length = (layer ? 0.3 : 0.23) * random.range(0.85, 1.15);
      const feather = new THREE.PlaneGeometry(0.085, length, 2, 3).translate(0, -length / 2, 0);
      const mesh = part(feather, layer ? m.featherDark : m.feather);
      mesh.position.set(Math.sin(a) * (0.17 + layer * 0.035), 0.535 - layer * 0.035, Math.cos(a) * (0.13 + layer * 0.03));
      mesh.rotation.set(0, a, 0, 'YXZ');
      mesh.rotateX(-(0.62 + layer * 0.08) - Math.abs(Math.sin(a)) * 0.22);
      torso.add(mesh);
    }
  }

  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.56, 0.01);
  torso.add(neckGroup);
  neckGroup.add(part(new THREE.CylinderGeometry(0.056, 0.064, 0.11, 12), m.skin, [0, 0.03, 0]));
  const head = buildHead(m);
  head.position.set(0, 0.145, 0.012);
  neckGroup.add(head);

  const left = buildArm(m, -1);
  const right = buildArm(m, 1);
  torso.add(left.shoulder, right.shoulder);
  left.shoulder.rotation.z = -0.13;
  right.shoulder.rotation.set(-0.3, 0, 0.14);
  right.elbow.rotation.x = -0.95;

  const cloak = new THREE.PlaneGeometry(0.72, 1.2, 10, 14).translate(0, -0.6, 0);
  const cloakPosition = cloak.attributes.position as THREE.BufferAttribute;
  const cloakBase = Float32Array.from(cloakPosition.array as Float32Array);
  const cloakMesh = part(cloak, m.robeDark, [0, 0.47, -0.15]);
  torso.add(cloakMesh);

  const { staff, crystal } = buildStaff(m);
  staff.position.set(0.345, 0, 0.34);
  body.add(staff);

  bakeStatic(head);
  bakeStatic(staff);
  for (const group of [hips, torso, ...legs, left.shoulder, right.shoulder, skirtGroup]) bakeStatic(group);
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  let walk = 0;
  let phase = 0;
  let landing = 0;
  let headYaw = 0;
  let headPitch = 0;
  const local = new THREE.Vector3();

  const animateCloak = (time: number) => {
    for (let i = 0; i < cloakPosition.count; i++) {
      const x = cloakBase[i * 3]!;
      const y = cloakBase[i * 3 + 1]!;
      const t = -y / 1.2;
      const billow = Math.sin(time * 1.8 + t * 3.2 + x * 4) * 0.028 * t + walk * (0.22 + Math.sin(time * 9 + t * 4) * 0.04) * t * t;
      cloakPosition.setXYZ(i, x * (0.62 + t * 0.55), y, -(t * t) * 0.17 - billow + Math.cos((x / 0.36) * 1.4) * -0.03);
    }
    cloakPosition.needsUpdate = true;
    cloak.computeVertexNormals();
  };

  return {
    root,
    highlight: m.highlight,
    height: 2.3,
    radius: 0.62,
    land() {
      landing = 1;
    },
    applyQuality(profile: QualityProfile) {
      const transmissive: [THREE.MeshPhysicalMaterial, number][] = [
        [m.skin, 0.035],
        [m.crystal, 0.55],
        [m.liquid, 0.8],
      ];
      for (const [material, value] of transmissive) {
        const next = profile.transmission ? value : 0;
        if (material.transmission !== next) {
          material.transmission = next;
          material.needsUpdate = true;
        }
      }
      m.crystal.emissiveIntensity = profile.bloom ? 2.4 : 1.2;
      m.eye.emissiveIntensity = profile.bloom ? 2.2 : 1;
    },
    update({ time, dt, moving, speed, jump, look }: CharacterState) {
      walk = damp(walk, moving ? 1 : 0, 10, dt);
      phase += dt * speed * 1.5 * (moving ? 1 : 0.3);
      landing = Math.max(0, landing - dt * 4.5);
      const breath = Math.sin(time * 1.8);
      const swing = Math.sin(phase);

      const [wide, tall] = squashStretch(jump, landing);
      body.scale.set(wide, tall, wide);
      body.position.y = Math.abs(Math.cos(phase)) * 0.06 * walk;
      hips.rotation.y = swing * 0.09 * walk;
      torso.rotation.x = 0.09 * walk;
      torso.rotation.y = -swing * 0.06 * walk;
      torso.scale.set(1 + breath * 0.006, 1 + breath * 0.012, 1 + breath * 0.014);

      const tuck = jump !== null ? Math.sin(jump * Math.PI) : 0;
      legs[0]!.rotation.x = swing * 0.62 * walk - tuck * 0.55;
      legs[1]!.rotation.x = -swing * 0.62 * walk - tuck * 0.2;
      skirtGroup.rotation.x = -0.04 * walk + Math.sin(phase * 2) * 0.03 * walk;
      left.shoulder.rotation.x = -swing * 0.5 * walk + Math.sin(time * 0.9) * 0.035 - tuck * 0.5;
      left.shoulder.rotation.z = -0.13 - (breath + 1) * 0.012 - tuck * 0.55;
      left.elbow.rotation.x = -0.18 - walk * 0.25;
      right.shoulder.rotation.x = -0.3 + swing * 0.07 * walk;
      staff.rotation.x = swing * 0.09 * walk;
      staff.position.y = Math.max(0, Math.sin(phase * 2)) * 0.05 * walk;
      crystal.rotation.y = time * 0.8;
      crystal.position.y = 2.0 + Math.sin(time * 2.2) * 0.012;

      // Head turns toward the point of interest, or idles around.
      let yaw = Math.sin(time * 0.37) * 0.32 + Math.sin(time * 0.13) * 0.2;
      let pitch = Math.sin(time * 0.29) * 0.05;
      if (look && !moving) {
        local.copy(look);
        root.worldToLocal(local);
        yaw = clamp(Math.atan2(local.x, local.z), -1.05, 1.05);
        pitch = clamp(-Math.atan2(local.y - 1.75, Math.hypot(local.x, local.z)), -0.3, 0.3);
      }
      if (moving) {
        yaw = 0;
        pitch = 0.04;
      }
      headYaw = dampAngle(headYaw, yaw, 4, dt);
      headPitch = damp(headPitch, pitch, 4, dt);
      neckGroup.rotation.set(headPitch, headYaw, breath * 0.008);
      animateCloak(time);
    },
  };
}
