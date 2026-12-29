/**
 * The Druid: an ancient symbiotic guardian fused with living bark, braided roots,
 * moss cushions, burnished heartwood gold veins, and subtle turquoise sap energy.
 */
import * as THREE from 'three';
import { clamp, damp, dampAngle } from '../../game/core/math';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext } from '../context';
import { bakeStatic, displaceRadial, part, taperedTube } from '../geometry';
import { createHighlight, highlightPatch } from '../materials';
import { squashStretch, type CharacterState, type CharacterView } from './character';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (points: [number, number][], segments = 24, start = 0, length = Math.PI * 2) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments, start, length);

/** Creates a slightly bent organic bark armor plate with natural taper. */
function barkPlateGeometry(width: number, height: number, curve: number, taperTop = 1, taperBottom = 0.72, thickness = 0.032) {
  const geo = new THREE.BoxGeometry(width, height, thickness, 4, 6, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = y / height + 0.5; // 0 bottom -> 1 top
    const wScale = taperBottom + (taperTop - taperBottom) * t;
    const arch = Math.cos((x / (width * 0.5)) * 1.15) * curve;
    const tip = t < 0.16 ? 1 - Math.abs(x / (width * 0.5)) * 0.45 : 1;
    const zCurve = Math.sin(t * Math.PI) * 0.018;
    const ridge = Math.abs(x) < width * 0.14 ? 0.014 * Math.sign(z || 1) : 0;
    pos.setXYZ(i, x * wScale, y * tip, z + arch + zCurve + ridge);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Creates a tapered drooping tendril/vine geometry hanging from local origin (0,0,0) downward. */
function tendrilGeometry(length: number, radius: number, swayX: number, swayZ: number, seed: number) {
  return taperedTube(
    [
      v(0, 0, 0),
      v(swayX * 0.4, -length * 0.34, swayZ * 0.4),
      v(-swayX * 0.3, -length * 0.68, swayZ * 0.75),
      v(swayX * 0.5, -length, swayZ * 0.3),
    ],
    radius,
    0.004,
    8,
    5,
    0.3,
    seed,
  );
}

/** Creates a rounded mossy tuft geometry using displaced noise. */
function mossClusterGeometry(radius: number, stretchX: number, stretchY: number, stretchZ: number, seed: number) {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  geo.scale(stretchX, stretchY, stretchZ);
  return displaceRadial(geo, radius * 0.36, 9, seed);
}

function createMaterials(ctx: BuildContext) {
  const highlight = createHighlight();
  const rim = () => highlightPatch(highlight);
  const t = ctx.textures;
  const std = (parameters: THREE.MeshStandardMaterialParameters) => ctx.materials.standard(parameters, rim());
  const phys = (parameters: THREE.MeshPhysicalMaterialParameters) => ctx.materials.physical(parameters, rim());

  const barkMap = t.bark.clone();
  const barkNorm = t.barkNormal.clone();
  barkMap.repeat.set(1.5, 1.5);
  barkNorm.repeat.set(1.5, 1.5);

  return {
    highlight,
    // Deep ancient ironwood core — dark enough to frame the bright gold & moss plates cleanly
    barkCore: std({ color: '#3b3027', map: barkMap, normalMap: barkNorm, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.9, metalness: 0.04 }),
    // Weathered oak bark armor plates — warm earthy bronze-brown that stands out against conifer green
    barkPlate: std({ color: '#6b5642', map: barkMap, normalMap: barkNorm, normalScale: new THREE.Vector2(1.7, 1.7), roughness: 0.78, metalness: 0.08 }),
    // Sunlit inner heartwood & sculpted face mask — high readability from game camera
    heartwood: std({ color: '#b59f7c', map: t.bark, normalMap: t.barkNormal, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.62, metalness: 0.05 }),
    // Ancient golden-bark veins & armor trim
    goldRoot: std({ color: '#c8ab68', map: t.bark, normalMap: t.barkNormal, roughness: 0.42, metalness: 0.58, emissive: '#3b2e12', emissiveIntensity: 0.22 }),
    // Deep weathered moss cushions & foliage (avoid flat bright lime!)
    moss: std({ color: '#3f5a3a', map: t.leaves, roughness: 0.94, side: THREE.DoubleSide, emissive: '#0e1a0d', emissiveIntensity: 0.14 }),
    mossCard: std({ color: '#4f6a44', map: t.leaves, alphaTest: 0.48, side: THREE.DoubleSide, roughness: 0.88, emissive: '#101d0e', emissiveIntensity: 0.14 }),
    // Mane / beard fiber in warm weathered umber-parchment tone
    mane: phys({ color: '#8f7d62', map: t.hair, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.62, anisotropy: 0.6, anisotropyRotation: Math.PI / 2 }),
    // Antlers: dark gnarled base transitioning to pale ivory-bone tips
    antler: std({ color: '#786752', map: t.bark, normalMap: t.barkNormal, roughness: 0.68 }),
    antlerTip: std({ color: '#d4c8ae', roughness: 0.5 }),
    // Living bioluminescent accents (muted turquoise & warm amber-gold — zero purple)
    sapCore: phys({ color: '#a6dcd0', emissive: '#4fa896', emissiveIntensity: 2.2, roughness: 0.12, clearcoat: 1, ior: 1.45, thickness: 0.12 }),
    seedGlow: std({ color: '#e6d39c', emissive: '#d6a952', emissiveIntensity: 1.7, roughness: 0.24 }),
    eye: std({ color: '#e5d49c', emissive: '#8cc9b8', emissiveIntensity: 1.8, roughness: 0.2 }),
    // Ground mycelial root pulse (crisp golden-amber aura ring)
    rootPulse: new THREE.MeshBasicMaterial({
      color: '#d6be7a',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  };
}

/** Builds the noble ancient sylvan face (inspired by weathered stag-sage guardians) and great crown antlers. */
function buildHead(m: ReturnType<typeof createMaterials>, animatedTendrils: THREE.Object3D[], glowingSeeds: THREE.Mesh[]) {
  const head = new THREE.Group();

  // Dark carved bark cranium + recessed shadow sockets
  const skull = new THREE.SphereGeometry(0.132, 22, 18);
  const sPos = skull.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i);
    const y = sPos.getY(i);
    const z = sPos.getZ(i);
    const jaw = y < 0 ? 1 - 0.24 * (-y / 0.132) : 1;
    const crown = y > 0.05 ? 1.06 : 1;
    sPos.setXYZ(i, x * 0.94 * jaw, y * 1.12 * crown, z * (z > 0 ? 1.04 : 0.95));
  }
  skull.computeVertexNormals();
  head.add(part(skull, m.barkCore));

  // Sculpted pale heartwood facial mask (serene, wise, lion-stag structure — NOT monstrous)
  const faceMask = new THREE.SphereGeometry(0.11, 20, 16, -Math.PI * 0.36, Math.PI * 0.72, 0.32, Math.PI * 0.66);
  faceMask.rotateY(Math.PI / 2);
  head.add(part(faceMask, m.heartwood, [0, 0.004, 0.056], [0.05, 0, 0], [0.95, 1.04, 0.72]));

  // Noble broad brow & swept sculpted cheekbones
  for (const side of [-1, 1]) {
    head.add(part(barkPlateGeometry(0.088, 0.032, 0.024, 1.15, 0.9, 0.022), m.barkPlate, [side * 0.044, 0.058, 0.128], [0.16, side * 0.28, side * -0.22]));
    head.add(part(new THREE.SphereGeometry(0.036, 10, 8), m.heartwood, [side * 0.054, -0.01, 0.116], [0, side * 0.25, side * -0.18], [1.12, 0.7, 0.72]));
    // Recessed dark eye sockets so luminous eyes read crisply
    head.add(part(new THREE.SphereGeometry(0.028, 10, 8), m.barkCore, [side * 0.042, 0.026, 0.126], [0, 0, 0], [1.3, 0.78, 0.68]));
    const eye = part(new THREE.SphereGeometry(0.013, 10, 8), m.eye, [side * 0.042, 0.026, 0.144], [0, 0, 0], [1.22, 0.78, 0.85]);
    eye.userData.keep = true;
    head.add(eye);
  }

  // Sculpted noble leonine-stag nose bridge & composed muzzle
  head.add(part(barkPlateGeometry(0.042, 0.082, 0.014, 0.82, 1.12, 0.018), m.heartwood, [0, 0.012, 0.146], [-0.12, 0, 0]));
  head.add(part(new THREE.SphereGeometry(0.026, 10, 8), m.barkCore, [0, -0.02, 0.162], [0.18, 0, 0], [1.38, 0.66, 0.76]));
  // Quiet, composed muzzle & upper lip flanking the nose bridge
  for (const side of [-1, 1]) {
    head.add(part(new THREE.SphereGeometry(0.028, 10, 8), m.heartwood, [side * 0.026, -0.04, 0.138], [0, side * 0.22, 0], [1.12, 0.74, 0.85]));
  }
  head.add(part(new THREE.SphereGeometry(0.042, 12, 10), m.barkPlate, [0, -0.056, 0.122], [0, 0, 0], [1.05, 0.62, 0.82]));

  // Low sculpted golden crown brow ridge tucked between antlers with exposed turquoise brow gem
  head.add(part(barkPlateGeometry(0.068, 0.095, 0.016, 0.58, 1.0, 0.018), m.goldRoot, [0, 0.106, 0.104], [-0.42, 0, 0]));
  const browGem = part(new THREE.OctahedronGeometry(0.019, 0), m.sapCore, [0, 0.084, 0.148], [0, 0, 0], [0.85, 1.25, 0.68]);
  browGem.userData.keep = true;
  head.add(browGem);
  glowingSeeds.push(browGem);

  // Expressive pointed sylvan ears sweeping gracefully upward and back beneath the antlers
  for (const side of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.038, 0.22, 7);
    ear.scale(0.5, 1, 1.08);
    head.add(part(ear, m.barkPlate, [side * 0.158, 0.072, -0.025], [-0.26, side * 0.62, side * -1.04]));
    head.add(part(new THREE.ConeGeometry(0.02, 0.13, 5), m.barkCore, [side * 0.16, 0.072, -0.008], [-0.26, side * 0.62, side * -1.04], [0.55, 1, 0.5]));
  }

  // Sculpted pointed leonine V-beard tapering cleanly below the chin
  for (const [x, y0, len, rTop] of [
    [0, -0.056, 0.23, 0.042],
    [-0.038, -0.048, 0.175, 0.028],
    [0.038, -0.048, 0.175, 0.028],
    [-0.068, -0.022, 0.16, 0.026],
    [0.068, -0.022, 0.16, 0.026],
  ] as const) {
    head.add(
      part(
        taperedTube([v(x, y0, 0.106 - Math.abs(x) * 0.35), v(x * 0.72, y0 - len * 0.52, 0.104 - Math.abs(x) * 0.25), v(x * 0.18, y0 - len, 0.088)], rTop, 0.006, 10, 7, 0.2, x * 12 + 5),
        x === 0 ? m.mane : Math.abs(x) > 0.05 ? m.barkPlate : m.heartwood,
      ),
    );
  }

  // Layered flowing mane sweeping outward and down the back of the head onto the shoulders
  const maneLocks = [
    [-2.85, 0.36, 0.05, 0.1], [-2.45, 0.39, 0.054, 0.085], [-2.05, 0.33, 0.046, 0.09],
    [-1.65, 0.28, 0.042, 0.08], [-1.25, 0.24, 0.036, 0.07],
    [1.25, 0.24, 0.036, 0.07], [1.65, 0.28, 0.042, 0.08], [2.05, 0.33, 0.046, 0.09],
    [2.45, 0.39, 0.054, 0.085], [2.85, 0.36, 0.05, 0.1], [Math.PI, 0.43, 0.058, 0.108],
  ] as const;
  for (let i = 0; i < maneLocks.length; i++) {
    const [a, len, rTop, yStart] = maneLocks[i]!;
    const out = Math.abs(a) > 2.2 ? 1.48 : 1.32;
    const start = v(Math.sin(a) * 0.095, yStart, Math.cos(a) * 0.09 - 0.02);
    const mid = v(Math.sin(a) * 0.14 * out, yStart - len * 0.46, Math.cos(a) * 0.135 * out - 0.042);
    const end = v(Math.sin(a) * 0.155 * out, yStart - len, Math.cos(a) * 0.13 * out - 0.085);
    const mat = i % 3 === 0 ? m.mane : i % 2 === 0 ? m.barkCore : m.barkPlate;
    head.add(part(taperedTube([start, mid, end], rTop, 0.008, 12, 6, 0.3, a * 9), mat));
  }
  // Upper crown mane sweep overlapping the top of the rear locks (hides any hard ring seam)
  head.add(part(taperedTube([v(0, 0.135, -0.02), v(0, 0.06, -0.14), v(0, -0.12, -0.185)], 0.072, 0.016, 12, 7, 0.24, 33), m.barkPlate));
  for (const side of [-1, 1]) {
    head.add(part(taperedTube([v(side * 0.05, 0.12, -0.03), v(side * 0.11, 0.03, -0.13), v(side * 0.14, -0.14, -0.17)], 0.052, 0.012, 10, 6, 0.26, side * 19), m.mane));
  }

  // Mossy crown ridge across the top of the head
  head.add(part(mossClusterGeometry(0.088, 1.38, 0.56, 1.25, 17), m.moss, [0, 0.144, -0.025]));
  head.add(part(mossClusterGeometry(0.055, 1.1, 0.55, 0.9, 23), m.moss, [0.068, 0.124, 0.026]));

  // Dramatic asymmetric great stag antlers (organic gnarled wood -> pale ivory-bone tines)
  for (const side of [-1, 1]) {
    const s = side;
    const asymmetry = side === 1 ? 1.07 : 0.95;
    head.add(
      part(
        taperedTube(
          [v(s * 0.08, 0.12, -0.02), v(s * 0.22, 0.25, -0.06), v(s * 0.34 * asymmetry, 0.42 * asymmetry, -0.01), v(s * 0.32 * asymmetry, 0.62 * asymmetry, 0.08)],
          0.036,
          0.008,
          24,
          9,
          0.32,
          side === 1 ? 3 : 9,
        ),
        m.antler,
      ),
    );
    // Forward brow tine
    head.add(
      part(
        taperedTube([v(s * 0.19, 0.23, -0.055), v(s * 0.18, 0.34, 0.04), v(s * 0.17, 0.44, 0.12)], 0.02, 0.005, 10, 6),
        m.antlerTip,
      ),
    );
    // Outer sweeping tine
    head.add(
      part(
        taperedTube([v(s * 0.31 * asymmetry, 0.37, -0.03), v(s * 0.44 * asymmetry, 0.45, -0.09), v(s * 0.48 * asymmetry, 0.58, -0.06)], 0.019, 0.004, 12, 6),
        m.antlerTip,
      ),
    );
    // Upper inner fork
    head.add(
      part(
        taperedTube([v(s * 0.33 * asymmetry, 0.46, 0.01), v(s * 0.26, 0.54, 0.06), v(s * 0.24, 0.63, 0.09)], 0.014, 0.003, 9, 5),
        m.antlerTip,
      ),
    );
    // Moss tufts & sprouting leaves on the antlers
    head.add(part(new THREE.PlaneGeometry(0.13, 0.13), m.mossCard, [s * 0.24, 0.3, -0.02], [-0.25, s * 0.55, s * 0.4]));
    head.add(part(new THREE.PlaneGeometry(0.1, 0.1), m.mossCard, [s * 0.37 * asymmetry, 0.46, -0.04], [0.2, s * -0.4, s * 0.6]));
  }

  // Extra asymmetric small shoot & hanging moss tendril on the larger right antler
  const antlerSprout = new THREE.Group();
  antlerSprout.position.set(0.32, 0.38, -0.02);
  antlerSprout.add(part(tendrilGeometry(0.24, 0.012, 0.03, 0.02, 41), m.barkPlate));
  const antlerSeed = part(new THREE.OctahedronGeometry(0.021, 0), m.seedGlow, [0.015, -0.25, 0.01], [0, 0, 0], [0.75, 1.35, 0.75]);
  antlerSeed.userData.keep = true;
  antlerSprout.add(antlerSeed);
  head.add(antlerSprout);
  animatedTendrils.push(antlerSprout);
  glowingSeeds.push(antlerSeed);

  return head;
}

/** Builds an asymmetric muscular bark arm with sculpted armor bracer (no wizard sleeves!). */
function buildArm(m: ReturnType<typeof createMaterials>, side: 1 | -1, animatedTendrils: THREE.Object3D[]) {
  const shoulder = new THREE.Group();
  shoulder.position.set(side * 0.315, 0.45, 0.01);

  // Upper arm: dark fibrous core wrapped in striated bark plates
  shoulder.add(part(new THREE.CapsuleGeometry(0.072, 0.2, 6, 12), m.barkCore, [0, -0.14, 0]));
  shoulder.add(part(barkPlateGeometry(0.1, 0.22, 0.028, 1.08, 0.82, 0.026), m.barkPlate, [side * 0.036, -0.13, 0], [0, side * Math.PI * 0.5, side * -0.1]));
  // Wrapping golden root sinew
  shoulder.add(part(new THREE.TorusGeometry(0.078, 0.008, 5, 18), m.goldRoot, [0, -0.19, 0], [Math.PI / 2 + 0.2, 0, side * 0.2]));

  const elbow = new THREE.Group();
  elbow.position.y = -0.285;
  shoulder.add(elbow);

  elbow.add(part(new THREE.CapsuleGeometry(0.056, 0.19, 6, 10), m.barkCore, [0, -0.115, 0]));

  if (side === 1) {
    // Right forearm (staff arm): dramatic heavy pointed bark gauntlet/bracer sweeping upward past the elbow
    elbow.add(part(barkPlateGeometry(0.125, 0.31, 0.04, 1.18, 0.78, 0.032), m.barkPlate, [0.038, -0.09, 0.01], [0, Math.PI / 2, -0.12]));
    elbow.add(part(barkPlateGeometry(0.09, 0.24, 0.025, 1.0, 0.72, 0.022), m.goldRoot, [0.056, -0.08, 0.012], [0, Math.PI / 2, -0.12]));
    elbow.add(part(mossClusterGeometry(0.052, 1.15, 0.55, 0.9, 51), m.moss, [0.02, -0.01, -0.02]));
  } else {
    // Left forearm: lighter spiraled living-vine vambrace with delicate sap vein
    elbow.add(part(barkPlateGeometry(0.095, 0.24, 0.032, 0.96, 0.76, 0.025), m.barkPlate, [-0.032, -0.11, 0.005], [0, -Math.PI / 2, 0.08]));
    elbow.add(
      part(
        taperedTube([v(-0.045, -0.01, 0.04), v(-0.055, -0.1, -0.02), v(-0.032, -0.19, 0.04), v(-0.02, -0.24, 0.01)], 0.012, 0.006, 12, 5),
        m.goldRoot,
      ),
    );
    const armTendril = new THREE.Group();
    armTendril.position.set(-0.055, -0.08, -0.02);
    armTendril.add(part(tendrilGeometry(0.22, 0.011, -0.025, -0.02, 57), m.moss));
    elbow.add(armTendril);
    animatedTendrils.push(armTendril);
  }

  // Sculpted organic hand with fingers/thumb silhouette
  elbow.add(part(new THREE.SphereGeometry(0.054, 12, 10), m.barkCore, [0, -0.275, 0.005], [0, 0, 0], [0.82, 1.05, 0.76]));
  elbow.add(part(barkPlateGeometry(0.072, 0.085, 0.016, 1, 0.85, 0.02), m.barkPlate, [side * 0.024, -0.27, 0.01], [0, side * Math.PI / 2, 0]));
  for (let f = -1; f <= 1; f++) {
    elbow.add(part(new THREE.CapsuleGeometry(0.011, 0.055, 4, 6), m.barkPlate, [side * 0.008, -0.34, f * 0.022], [f * 0.14, 0, side * -0.12]));
  }
  elbow.add(part(new THREE.CapsuleGeometry(0.014, 0.042, 4, 6), m.barkPlate, [-side * 0.036, -0.285, 0.042], [0.65, 0, side * 0.45]));

  return { shoulder, elbow };
}

/** Builds the living symbiotic staff: double-helix roots cradling a breathing turquoise-gold seed-heart. */
function buildStaff(m: ReturnType<typeof createMaterials>, animatedTendrils: THREE.Object3D[], glowingSeeds: THREE.Mesh[]) {
  const staff = new THREE.Group();

  // Primary gnarled root trunk
  staff.add(
    part(
      taperedTube(
        [v(0, 0.02, 0), v(0.026, 0.52, 0.018), v(-0.022, 1.08, -0.018), v(0.018, 1.56, 0.01), v(0, 1.84, 0)],
        0.028,
        0.044,
        36,
        9,
        0.55,
        9,
      ),
      m.barkPlate,
    ),
  );
  // Secondary twisting golden-root helix climbing up the shaft
  staff.add(
    part(
      taperedTube(
        [
          v(-0.02, 0.16, 0.018),
          v(-0.038, 0.54, -0.022),
          v(0.036, 0.94, 0.022),
          v(-0.032, 1.38, -0.02),
          v(0.034, 1.72, 0.022),
          v(-0.01, 1.86, 0),
        ],
        0.014,
        0.011,
        32,
        6,
        0.25,
        14,
      ),
      m.goldRoot,
    ),
  );

  // Living root cradle forming an organic crown cage at top (like grasping ancient fingers)
  const branchAngles = [0, 2.05, 4.18];
  for (let i = 0; i < branchAngles.length; i++) {
    const a = branchAngles[i]!;
    const h = i === 0 ? 2.26 : i === 1 ? 2.18 : 2.1;
    const reach = i === 0 ? 0.13 : 0.11;
    staff.add(
      part(
        taperedTube(
          [
            v(Math.sin(a) * 0.02, 1.78, Math.cos(a) * 0.02),
            v(Math.sin(a) * reach, 1.94, Math.cos(a) * reach),
            v(Math.sin(a + 0.35) * (reach * 0.95), h - 0.1, Math.cos(a + 0.35) * (reach * 0.95)),
            v(Math.sin(a + 0.6) * 0.035, h, Math.cos(a + 0.6) * 0.035),
          ],
          0.028,
          0.006,
          24,
          7,
          0.35,
          20 + i,
        ),
        i === 0 ? m.antler : m.barkPlate,
      ),
    );
  }

  // Moss cushion & sprouting leaves around the living crown collar
  staff.add(part(mossClusterGeometry(0.068, 1.15, 0.72, 1.1, 61), m.moss, [0, 1.78, 0]));
  const random = createRandom(18);
  for (let i = 0; i < 8; i++) {
    const a = random.range(0, Math.PI * 2);
    staff.add(
      part(
        new THREE.PlaneGeometry(0.14, 0.14),
        m.mossCard,
        [Math.sin(a) * 0.085, random.range(1.72, 2.04), Math.cos(a) * 0.085],
        [random.range(-0.9, 0.9), a, random.range(-0.9, 0.9)],
      ),
    );
  }

  // Subtle hanging root tendril swaying from the staff crown
  const staffTendril = new THREE.Group();
  staffTendril.position.set(0.06, 1.84, 0.05);
  staffTendril.add(part(tendrilGeometry(0.32, 0.011, 0.03, 0.02, 77), m.moss));
  staff.add(staffTendril);
  animatedTendrils.push(staffTendril);

  // Heart-seed floating inside the branch cradle
  const heartSeed = part(new THREE.OctahedronGeometry(0.072, 1), m.sapCore, [0, 2.02, 0], [0, 0.4, 0], [0.76, 1.38, 0.76]);
  heartSeed.userData.keep = true;
  staff.add(heartSeed);

  // Orbiting tiny golden-amber seeds around the crown
  const orbitGroup = new THREE.Group();
  orbitGroup.position.set(0, 2.02, 0);
  const orbitSeeds: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const seed = part(new THREE.OctahedronGeometry(0.02, 0), m.seedGlow, [0, 0, 0], [0, 0, 0], [0.7, 1.3, 0.7]);
    seed.userData.keep = true;
    orbitGroup.add(seed);
    orbitSeeds.push(seed);
    glowingSeeds.push(seed);
  }
  staff.add(orbitGroup);

  return { staff, heartSeed, orbitGroup, orbitSeeds };
}

/** Creates a lightweight GPU-cheap spore & golden pollen cloud around the Druid. */
function buildOrganicParticles(ctx: BuildContext) {
  const count = 28;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const random = createRandom(404);
  const gold = new THREE.Color('#dfd0a0');
  const turquoise = new THREE.Color('#7cbab0');
  const mossGold = new THREE.Color('#b6c286');

  for (let i = 0; i < count; i++) {
    const isCrown = i < 12;
    const angle = random.range(0, Math.PI * 2);
    const radius = isCrown ? random.range(0.22, 0.62) : random.range(0.32, 0.78);
    const y = isCrown ? random.range(1.65, 2.38) : random.range(0.18, 1.75);
    positions.set([Math.sin(angle) * radius, y, Math.cos(angle) * radius], i * 3);
    const c = i % 3 === 0 ? turquoise : i % 3 === 1 ? gold : mossGold;
    c.toArray(colors, i * 3);
    seeds.set([random.next(), random.next(), random.next(), random.next()], i * 4);
  }

  const basePositions = Float32Array.from(positions);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.085,
    map: ctx.textures.dot,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  const update = (time: number) => {
    if (!points.visible) return;
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const s0 = seeds[i * 4]!;
      const s1 = seeds[i * 4 + 1]!;
      const s2 = seeds[i * 4 + 2]!;
      const drift = (time * (0.12 + s0 * 0.14) + s1) % 1;
      const bx = basePositions[i * 3]!;
      const by = basePositions[i * 3 + 1]!;
      const bz = basePositions[i * 3 + 2]!;
      const swirlX = Math.sin(time * (0.55 + s2 * 0.4) + s0 * 6.28) * 0.11;
      const swirlZ = Math.cos(time * (0.48 + s1 * 0.4) + s2 * 6.28) * 0.11;
      pos.setXYZ(i, bx + swirlX, by + (drift - 0.5) * 0.48, bz + swirlZ);
    }
    pos.needsUpdate = true;
    material.opacity = 0.62 + Math.sin(time * 1.4) * 0.18;
  };

  return { points, update };
}

export function createDruid(ctx: BuildContext): CharacterView {
  const m = createMaterials(ctx);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const animatedTendrils: THREE.Object3D[] = [];
  const glowingSeeds: THREE.Mesh[] = [];

  // Subtle living mycelial root pulse ring on the ground beneath the Druid
  const pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.52, 48).rotateX(-Math.PI / 2), m.rootPulse);
  pulseRing.position.y = 0.045;
  pulseRing.userData.keep = true;
  root.add(pulseRing);

  // Subtle spore & golden pollen cloud around the guardian
  const particles = buildOrganicParticles(ctx);
  root.add(particles.points);

  const hips = new THREE.Group();
  hips.position.y = 0.98;
  body.add(hips);

  // Sturdy legs wrapped in carved bark greaves & root-bound dark boots (clearly readable)
  const legs = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0, 0);
    leg.add(part(new THREE.CapsuleGeometry(0.088, 0.3, 4, 10), m.barkCore, [0, -0.25, 0]));
    leg.add(part(barkPlateGeometry(0.115, 0.32, 0.032, 1.08, 0.78, 0.028), m.barkPlate, [0, -0.25, 0.055], [-0.04, 0, 0]));
    // Lower leg greaves
    leg.add(part(new THREE.CapsuleGeometry(0.068, 0.32, 4, 10), m.barkCore, [0, -0.64, 0]));
    leg.add(part(barkPlateGeometry(0.11, 0.28, 0.03, 1.12, 0.8, 0.028), m.barkPlate, [0, -0.63, 0.052], [0.05, 0, 0]));
    leg.add(part(new THREE.TorusGeometry(0.078, 0.01, 6, 16), m.goldRoot, [0, -0.49, 0.01], [Math.PI / 2, 0, 0]));
    // Grounded root-clad boots
    leg.add(part(new THREE.CylinderGeometry(0.09, 0.085, 0.2, 12), m.barkCore, [0, -0.83, 0]));
    leg.add(part(new THREE.CapsuleGeometry(0.08, 0.14, 6, 12), m.barkCore, [0, -0.91, 0.05], [Math.PI / 2, 0, 0], [1.14, 1, 0.82]));
    leg.add(part(barkPlateGeometry(0.09, 0.13, 0.018, 0.9, 1.15, 0.022), m.barkPlate, [0, -0.89, 0.1], [-1.15, 0, 0]));
    hips.add(leg);
    return leg;
  });

  // Layered armored bark tassets & moss-covered hip drape (replaces flat wizard robe!)
  const skirtGroup = new THREE.Group();
  hips.add(skirtGroup);
  const tassetCount = 9;
  for (let i = 0; i < tassetCount; i++) {
    const a = (i / tassetCount) * Math.PI * 2;
    // Leave a clean V-opening in front so the armored legs read clearly
    if (Math.abs(Math.sin(a)) < 0.24 && Math.cos(a) > 0) continue;
    const isBack = Math.cos(a) < -0.2;
    const length = isBack ? 0.72 : 0.62;
    const plate = part(
      barkPlateGeometry(isBack ? 0.17 : 0.15, length, 0.032, 0.78, 1.14, 0.03),
      i % 2 === 0 ? m.barkPlate : m.barkCore,
    );
    plate.position.set(Math.sin(a) * 0.22, -length * 0.44 + 0.04, Math.cos(a) * 0.18);
    plate.rotation.set(0, a, 0, 'YXZ');
    plate.rotateX(-0.22);
    skirtGroup.add(plate);
    if (i % 2 === 0) {
      const trim = part(barkPlateGeometry(0.038, length * 0.78, 0.01, 0.8, 0.5, 0.014), m.goldRoot);
      trim.position.set(Math.sin(a) * 0.242, -length * 0.4 + 0.04, Math.cos(a) * 0.2);
      trim.rotation.set(0, a, 0, 'YXZ');
      trim.rotateX(-0.22);
      skirtGroup.add(trim);
    }
  }

  // Tucked living moss hip girdle (hugs waist naturally without puffy green blobs)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.24 && Math.cos(a) > 0.5) continue;
    skirtGroup.add(
      part(
        mossClusterGeometry(0.08, 1.25, 0.85, 0.56, 80 + i),
        m.moss,
        [Math.sin(a) * 0.225, -0.015 + (i % 2) * 0.02, Math.cos(a) * 0.18],
        [0.18, a, 0],
      ),
    );
  }

  // Interwoven golden-root V-belt & central heart-seed sigil
  for (const side of [-1, 1]) {
    hips.add(
      part(
        taperedTube(
          [v(0, -0.01, 0.215), v(side * 0.13, 0.06, 0.19), v(side * 0.24, 0.08, 0.04), v(side * 0.16, 0.08, -0.17), v(0, 0.07, -0.195)],
          0.024,
          0.016,
          18,
          6,
        ),
        m.goldRoot,
      ),
    );
  }
  hips.add(part(barkPlateGeometry(0.095, 0.13, 0.018, 1.15, 0.42, 0.028), m.barkPlate, [0, 0.01, 0.225]));
  const beltSeed = part(new THREE.OctahedronGeometry(0.024, 0), m.seedGlow, [0, 0.02, 0.248], [0, 0, 0], [0.85, 1.25, 0.65]);
  beltSeed.userData.keep = true;
  hips.add(beltSeed);
  glowingSeeds.push(beltSeed);

  // Broad, powerful ancient guardian torso
  const torso = new THREE.Group();
  torso.position.y = 1.03;
  body.add(torso);

  // Striated muscular core
  torso.add(
    part(
      lathe(
        [
          [0.17, -0.04],
          [0.205, 0.12],
          [0.285, 0.3],
          [0.295, 0.44],
          [0.22, 0.54],
          [0.1, 0.58],
        ],
        24,
      ),
      m.barkCore,
      [0, 0, 0],
      [0, 0, 0],
      [1.08, 1, 0.78],
    ),
  );

  // Sculpted layered V-chest bark cuirass & burnished golden sternum crest (no flat box shelf!)
  torso.add(part(barkPlateGeometry(0.18, 0.34, 0.036, 0.92, 0.16, 0.036), m.barkPlate, [0, 0.29, 0.21], [-0.14, 0, 0]));
  torso.add(part(barkPlateGeometry(0.105, 0.32, 0.024, 0.98, 0.14, 0.028), m.goldRoot, [0, 0.28, 0.238], [-0.16, 0, 0]));
  for (const side of [-1, 1]) {
    // Sweeping angled pectoral armor plates forming a heroic layered V-collar
    torso.add(
      part(
        barkPlateGeometry(0.22, 0.19, 0.038, 1.16, 0.58, 0.036),
        m.barkPlate,
        [side * 0.155, 0.4, 0.168],
        [-0.22, side * 0.42, side * -0.34],
      ),
    );
    torso.add(
      part(
        barkPlateGeometry(0.17, 0.13, 0.026, 1.08, 0.46, 0.024),
        m.heartwood,
        [side * 0.13, 0.45, 0.182],
        [-0.26, side * 0.44, side * -0.42],
      ),
    );
    // Diagonal golden root ribs spiraling around torso (organic asymmetric detail)
    torso.add(
      part(
        taperedTube(
          [
            v(0, 0.18, 0.235),
            v(side * 0.16, 0.24, 0.22),
            v(side * 0.26, 0.36, 0.09),
            v(side * 0.21, 0.48, -0.06),
          ],
          0.017,
          0.011,
          16,
          6,
        ),
        m.goldRoot,
      ),
    );
    torso.add(
      part(
        taperedTube(
          [v(0, 0.04, 0.21), v(side * 0.14, 0.12, 0.2), v(side * 0.22, 0.22, 0.12)],
          0.012,
          0.008,
          12,
          5,
        ),
        m.heartwood,
      ),
    );
  }

  // Living heartwood core clearly visible in the chest socket, pulsing softly with turquoise sap
  const chestCore = part(new THREE.OctahedronGeometry(0.046, 1), m.sapCore, [0, 0.355, 0.285], [0, 0.4, 0], [0.82, 1.32, 0.62]);
  chestCore.userData.keep = true;
  torso.add(chestCore);
  glowingSeeds.push(chestCore);

  // Asymmetric pauldrons (distinct strong silhouette from every angle!)
  // Right shoulder (+1, staff side): massive layered bark-feather mantle + thick moss cushion
  torso.add(part(barkPlateGeometry(0.24, 0.28, 0.068, 0.72, 1.18, 0.042), m.barkPlate, [0.335, 0.43, 0], [0, Math.PI / 2, -0.58]));
  torso.add(part(barkPlateGeometry(0.18, 0.22, 0.048, 0.65, 1.12, 0.032), m.heartwood, [0.375, 0.39, 0.01], [0, Math.PI / 2, -0.66]));
  torso.add(part(mossClusterGeometry(0.115, 1.25, 0.68, 1.1, 91), m.moss, [0.3, 0.535, -0.01], [0, 0, -0.2]));

  // Left shoulder (-1): ridged bark guard with upward broken-branch spires & glowing spore bud
  torso.add(part(barkPlateGeometry(0.2, 0.22, 0.056, 0.86, 1.1, 0.038), m.barkPlate, [-0.315, 0.44, 0.0], [0, -Math.PI / 2, 0.48]));
  torso.add(
    part(
      taperedTube([v(-0.27, 0.49, -0.06), v(-0.34, 0.64, -0.1), v(-0.39, 0.78, -0.07)], 0.028, 0.006, 14, 6, 0.35, 111),
      m.antler,
    ),
  );
  torso.add(
    part(
      taperedTube([v(-0.31, 0.5, 0.02), v(-0.38, 0.61, 0.04), v(-0.42, 0.69, 0.02)], 0.018, 0.005, 10, 5),
      m.antlerTip,
    ),
  );
  torso.add(part(mossClusterGeometry(0.095, 1.15, 0.62, 1.0, 97), m.moss, [-0.26, 0.54, -0.02], [0, 0, 0.22]));
  const shoulderBud = part(new THREE.OctahedronGeometry(0.024, 0), m.sapCore, [-0.29, 0.585, 0.03], [0, 0, 0], [0.85, 1.25, 0.85]);
  shoulderBud.userData.keep = true;
  torso.add(shoulderBud);
  glowingSeeds.push(shoulderBud);

  // Hanging organic root/moss tendrils under both pauldrons (animated gently in idle/walk)
  for (const [side, count] of [
    [1, 3],
    [-1, 2],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const tendril = new THREE.Group();
      tendril.position.set(side * (0.31 + i * 0.035), 0.39 - i * 0.02, -0.05 + i * 0.055);
      tendril.add(part(tendrilGeometry(0.32 + i * 0.08, 0.013, side * 0.025, -0.02, 120 + i + side), i % 2 ? m.moss : m.barkPlate));
      torso.add(tendril);
      animatedTendrils.push(tendril);
    }
  }

  // Sculpted back moss-and-bark collar & cascading living mantle (replaces wizard cloak!)
  const random = createRandom(33);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    if (Math.cos(a) > 0.55) continue;
    torso.add(
      part(
        mossClusterGeometry(0.085, 1.1, 0.72, 1.0, 140 + i),
        m.moss,
        [Math.sin(a) * 0.2, 0.555, Math.cos(a) * 0.145],
      ),
    );
  }
  // Articulated cascading bark-and-moss mantle at the back (subtle organic texture for top-down game view!)
  const mantle = new THREE.PlaneGeometry(0.72, 1.18, 10, 14).translate(0, -0.59, 0);
  const mp = mantle.attributes.position as THREE.BufferAttribute;
  const mantleBase = Float32Array.from(mp.array as Float32Array);
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i);
    const y = mp.getY(i);
    const t = -y / 1.18;
    if (t > 0.72) {
      const ragged = Math.abs(Math.sin(x * 16)) * 0.14 * ((t - 0.72) / 0.28);
      mantleBase[i * 3 + 1] = y + ragged;
    }
  }
  const mantleMesh = part(mantle, m.barkCore, [0, 0.5, -0.17]);
  mantleMesh.userData.keep = true;
  torso.add(mantleMesh);
  // Sculpted overlapping bark spine plates cascading down the upper back
  for (let i = -2; i <= 2; i++) {
    const h = 0.62 - Math.abs(i) * 0.09;
    torso.add(
      part(
        barkPlateGeometry(0.125, h, 0.028, 0.88, 0.44, 0.028),
        i === 0 ? m.heartwood : m.barkPlate,
        [i * 0.095, 0.48 - h * 0.34, -0.185 + Math.abs(i) * 0.022],
        [0.16, i * -0.18, i * 0.06],
      ),
    );
    if (i !== 0) {
      torso.add(
        part(
          mossClusterGeometry(0.056, 1.1, 0.75, 0.55, 160 + i),
          m.moss,
          [i * 0.11, 0.44 - Math.abs(i) * 0.04, -0.195 + Math.abs(i) * 0.02],
        ),
      );
    }
  }
  // Golden spine crest seam down the center back (strong figure-ground read from game camera)
  torso.add(part(barkPlateGeometry(0.042, 0.52, 0.012, 0.9, 0.35, 0.018), m.goldRoot, [0, 0.28, -0.215], [0.16, 0, 0]));
  // Asymmetric wild twig sprouting from right upper back (echoes reference silhouette!)
  torso.add(
    part(
      taperedTube([v(0.14, 0.44, -0.15), v(0.24, 0.62, -0.19), v(0.28, 0.78, -0.16)], 0.022, 0.004, 10, 6, 0.3, 155),
      m.antler,
    ),
  );
  torso.add(
    part(new THREE.PlaneGeometry(0.12, 0.12), m.mossCard, [0.27, 0.72, -0.15], [random.range(-0.3, 0.3), 0.4, 0.5]),
  );

  // Neck & Head
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.57, 0.015);
  torso.add(neckGroup);
  neckGroup.add(part(new THREE.CylinderGeometry(0.068, 0.082, 0.13, 12), m.barkCore, [0, 0.03, 0]));
  neckGroup.add(part(new THREE.TorusGeometry(0.096, 0.018, 6, 20), m.goldRoot, [0, -0.01, 0.01], [Math.PI / 2 + 0.12, 0, 0]));
  const head = buildHead(m, animatedTendrils, glowingSeeds);
  head.position.set(0, 0.155, 0.015);
  neckGroup.add(head);

  // Arms
  const left = buildArm(m, -1, animatedTendrils);
  const right = buildArm(m, 1, animatedTendrils);
  torso.add(left.shoulder, right.shoulder);
  left.shoulder.rotation.z = -0.16;
  right.shoulder.rotation.set(-0.28, 0, 0.16);
  right.elbow.rotation.x = -0.94;

  // Living Staff
  const { staff, heartSeed, orbitGroup, orbitSeeds } = buildStaff(m, animatedTendrils, glowingSeeds);
  staff.position.set(0.39, 0, 0.34);
  body.add(staff);

  // Bake static groups (skipping animated meshes marked userData.keep = true)
  bakeStatic(head);
  bakeStatic(staff);
  for (const group of [hips, torso, ...legs, left.shoulder, right.shoulder, skirtGroup]) bakeStatic(group);

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && mesh !== pulseRing) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  let walk = 0;
  let phase = 0;
  let landing = 0;
  let headYaw = 0;
  let headPitch = 0;
  let bloomActive = true;
  const local = new THREE.Vector3();

  const animateMantle = (time: number) => {
    for (let i = 0; i < mp.count; i++) {
      const x = mantleBase[i * 3]!;
      const y = mantleBase[i * 3 + 1]!;
      const t = -y / 1.22;
      const sway = Math.sin(time * 1.45 + t * 2.8 + x * 3.6) * 0.026 * t;
      const trail = walk * (0.2 + Math.sin(time * 8 + t * 4) * 0.04) * t * t;
      mp.setXYZ(i, x * (0.68 + t * 0.44), y, -(t * t) * 0.19 - trail - sway + Math.cos((x / 0.38) * 1.4) * -0.025);
    }
    mp.needsUpdate = true;
    mantle.computeVertexNormals();
  };

  return {
    root,
    highlight: m.highlight,
    height: 2.4,
    radius: 0.65,
    land() {
      landing = 1;
    },
    applyQuality(profile: QualityProfile) {
      bloomActive = profile.bloom;
      const nextTrans = profile.transmission ? 0.5 : 0;
      if (m.sapCore.transmission !== nextTrans) {
        m.sapCore.transmission = nextTrans;
        m.sapCore.needsUpdate = true;
      }
      particles.points.visible = profile.particles > 0;
      pulseRing.visible = profile.level !== 'low';
      m.sapCore.emissiveIntensity = bloomActive ? 2.1 : 1.0;
      m.seedGlow.emissiveIntensity = bloomActive ? 1.8 : 0.9;
      m.eye.emissiveIntensity = bloomActive ? 1.8 : 0.95;
    },
    update({ time, dt, moving, speed, jump, look }: CharacterState) {
      walk = damp(walk, moving ? 1 : 0, 10, dt);
      phase += dt * speed * 1.5 * (moving ? 1 : 0.3);
      landing = Math.max(0, landing - dt * 4.5);

      const breath = Math.sin(time * 1.45);
      const deepPulse = Math.sin(time * 0.72);
      const swing = Math.sin(phase);

      // Weighty ancient-guardian breathing & motion
      const [wide, tall] = squashStretch(jump, landing);
      body.scale.set(wide, tall, wide);
      body.position.y = Math.abs(Math.cos(phase)) * 0.055 * walk + breath * 0.008 * (1 - walk);
      hips.rotation.y = swing * 0.085 * walk + deepPulse * 0.02 * (1 - walk);
      torso.rotation.x = 0.085 * walk + breath * 0.016 * (1 - walk);
      torso.rotation.y = -swing * 0.06 * walk + Math.sin(time * 0.42) * 0.032 * (1 - walk);
      torso.scale.set(1 + breath * 0.011, 1 + breath * 0.014, 1 + breath * 0.018);

      const tuck = jump !== null ? Math.sin(jump * Math.PI) : 0;
      legs[0]!.rotation.x = swing * 0.6 * walk - tuck * 0.55;
      legs[1]!.rotation.x = -swing * 0.6 * walk - tuck * 0.2;
      skirtGroup.rotation.x = -0.04 * walk + Math.sin(phase * 2) * 0.025 * walk;

      left.shoulder.rotation.x = -swing * 0.46 * walk + Math.sin(time * 0.8) * 0.04 - tuck * 0.5;
      left.shoulder.rotation.z = -0.16 - (breath + 1) * 0.016 - tuck * 0.5;
      left.elbow.rotation.x = -0.22 - walk * 0.22 + breath * 0.025;
      right.shoulder.rotation.x = -0.28 + swing * 0.07 * walk + breath * 0.015;

      // Living staff breathing & sway
      staff.rotation.x = swing * 0.085 * walk + Math.sin(time * 0.9) * 0.012 * (1 - walk);
      staff.rotation.z = Math.sin(time * 0.65) * 0.01 * (1 - walk);
      staff.position.y = Math.max(0, Math.sin(phase * 2)) * 0.048 * walk;

      heartSeed.rotation.y = time * 0.72;
      heartSeed.position.y = 2.02 + Math.sin(time * 1.9) * 0.022;
      heartSeed.scale.set(0.76 + breath * 0.04, 1.38 + breath * 0.06, 0.76 + breath * 0.04);

      orbitGroup.rotation.y = time * 0.55;
      for (let i = 0; i < orbitSeeds.length; i++) {
        const a = (i / orbitSeeds.length) * Math.PI * 2;
        const r = 0.17 + Math.sin(time * 1.3 + i * 2.1) * 0.025;
        orbitSeeds[i]!.position.set(Math.sin(a) * r, Math.sin(time * 1.8 + i * 2.2) * 0.075, Math.cos(a) * r);
        orbitSeeds[i]!.rotation.y = time * 1.4 + i;
      }

      // Organic sway for hanging root tendrils & antler sprout
      for (let i = 0; i < animatedTendrils.length; i++) {
        const t = animatedTendrils[i]!;
        const offset = i * 1.37;
        t.rotation.x = Math.sin(time * 1.25 + offset) * 0.08 + walk * 0.18;
        t.rotation.z = Math.cos(time * 0.95 + offset) * 0.065;
      }

      // Subtle living glow pulse on sap core, eyes, and seeds
      const glowPulse = 0.88 + Math.sin(time * 1.65) * 0.18;
      m.sapCore.emissiveIntensity = (bloomActive ? 2.1 : 1.0) * glowPulse;
      m.seedGlow.emissiveIntensity = (bloomActive ? 1.8 : 0.9) * (0.86 + Math.sin(time * 1.9 + 0.8) * 0.2);
      m.eye.emissiveIntensity = (bloomActive ? 1.8 : 0.95) * (0.9 + Math.sin(time * 1.1) * 0.12);

      // Gentle golden mycelial root pulse expanding softly around the Druid's feet
      if (pulseRing.visible) {
        const cycle = (time * 0.34) % 1;
        const scale = 0.85 + cycle * 1.95;
        pulseRing.scale.setScalar(scale);
        m.rootPulse.opacity = Math.sin(cycle * Math.PI) * (moving ? 0.18 : 0.28);
      }

      // Head tracking / calm ancient idle curiosity
      let yaw = Math.sin(time * 0.34) * 0.28 + Math.sin(time * 0.12) * 0.18;
      let pitch = Math.sin(time * 0.26) * 0.045;
      if (look && !moving) {
        local.copy(look);
        root.worldToLocal(local);
        yaw = clamp(Math.atan2(local.x, local.z), -1.0, 1.0);
        pitch = clamp(-Math.atan2(local.y - 1.8, Math.hypot(local.x, local.z)), -0.28, 0.28);
      }
      if (moving) {
        yaw = 0;
        pitch = 0.04;
      }
      headYaw = dampAngle(headYaw, yaw, 3.6, dt);
      headPitch = damp(headPitch, pitch, 3.6, dt);
      neckGroup.rotation.set(headPitch, headYaw, Math.sin(time * 0.5) * 0.025 + breath * 0.008);

      animateMantle(time);
      particles.update(time);
    },
  };
}
