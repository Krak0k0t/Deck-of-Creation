/** Procedural card visuals: living seeds/sprouts, root-bind vines, spore clouds, heal waves, and targeting rings. */
import * as THREE from 'three';
import { heightAt } from '../../game/arena/heightfield';
import type { Vec2 } from '../../game/core/math';
import type { Entity } from '../../game/entities/EntitySystem';
import { taperedTube } from '../geometry';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function disposeGroup(group: THREE.Object3D) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of materials) m.dispose();
  });
}

function buildRingGeometry(radius: number, thickness: number, segments = 48): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(Math.max(0.05, radius - thickness), radius, segments);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/* ---------- Life Seed & Life Sprout ---------- */

export interface PlantVisual {
  id: string;
  stage: 'seed' | 'sprout';
  root: THREE.Group;
  age: number;
  baseY: number;
}

function createSeedMesh(): THREE.Group {
  const group = new THREE.Group();
  const rootMat = new THREE.MeshStandardMaterial({ color: '#4d3a28', roughness: 0.88 });
  const seedMat = new THREE.MeshStandardMaterial({
    color: '#2c594e',
    emissive: '#78d2b6',
    emissiveIntensity: 1.5,
    roughness: 0.28,
    metalness: 0.25,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#9c7834',
    emissive: '#e0bc68',
    emissiveIntensity: 1.2,
    roughness: 0.35,
    metalness: 0.4,
  });

  // Glowing seed pod nestled in a tiny cup of thin golden roots.
  const pod = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 1), seedMat);
  pod.position.y = 0.22;
  pod.scale.set(0.85, 1.35, 0.85);
  pod.castShadow = true;
  group.add(pod);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 6, 18), goldMat);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.04;
  group.add(halo);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const tendril = new THREE.Mesh(
      taperedTube(
        [
          v(Math.sin(a) * 0.08, 0.14, Math.cos(a) * 0.08),
          v(Math.sin(a) * 0.28, 0.08, Math.cos(a) * 0.28),
          v(Math.sin(a) * 0.42, 0.01, Math.cos(a) * 0.42),
        ],
        0.025,
        0.008,
        8,
        5,
      ),
      rootMat,
    );
    group.add(tendril);
  }
  return group;
}

function createSproutMesh(): THREE.Group {
  const group = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: '#3f6b3e', roughness: 0.72 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#5fa17b',
    emissive: '#3e8c72',
    emissiveIntensity: 0.7,
    side: THREE.DoubleSide,
    roughness: 0.52,
  });
  const bloomMat = new THREE.MeshStandardMaterial({
    color: '#9ee8cc',
    emissive: '#76e0be',
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#caa24e',
    emissive: '#e9c874',
    emissiveIntensity: 1.4,
    roughness: 0.35,
  });

  const stem = new THREE.Mesh(
    taperedTube([v(0, 0, 0), v(0.05, 0.32, 0.02), v(-0.02, 0.64, 0)], 0.05, 0.022, 10, 6),
    stemMat,
  );
  stem.castShadow = true;
  group.add(stem);

  // Leaf shape shared across 4 unfurling leaves.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.16, 0.16, 0, 0.4);
  leafShape.quadraticCurveTo(-0.16, 0.16, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 6);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(0, 0.26 + (i % 2) * 0.12, 0);
    leaf.rotation.set(-0.92, a, 0);
    leaf.castShadow = true;
    group.add(leaf);
  }

  // Radiant golden-turquoise bud at crown.
  const bud = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), bloomMat);
  bud.position.set(-0.01, 0.72, 0);
  bud.scale.set(0.95, 1.25, 0.95);
  group.add(bud);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 6, 24), goldMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);

  return group;
}

/* ---------- Root-bind vine rings on rooted targets ---------- */

interface RootBindVisual {
  targetId: string;
  root: THREE.Group;
  progress: number;
  active: boolean;
}

function createRootBindMesh(): THREE.Group {
  const group = new THREE.Group();
  const vineMat = new THREE.MeshStandardMaterial({
    color: '#463726',
    emissive: '#3e6e58',
    emissiveIntensity: 0.45,
    roughness: 0.85,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#214c42',
    emissive: '#6cc8ae',
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const vine = new THREE.Mesh(
      taperedTube(
        [
          v(Math.sin(a) * 1.15, 0, Math.cos(a) * 1.15),
          v(Math.sin(a + 0.35) * 0.9, 0.38, Math.cos(a + 0.35) * 0.9),
          v(Math.sin(a + 0.75) * 0.7, 0.78, Math.cos(a + 0.75) * 0.7),
        ],
        0.075,
        0.02,
        10,
        6,
      ),
      vineMat,
    );
    group.add(vine);
  }
  const groundRing = new THREE.Mesh(buildRingGeometry(1.22, 0.14, 32), glowMat);
  groundRing.position.y = 0.06;
  group.add(groundRing);
  return group;
}

/* ---------- Transient Spell VFX (Spore Cloud & Breath Wave) ---------- */

interface TransientEffect {
  kind: 'spore' | 'breath' | 'summonRing';
  root: THREE.Group;
  age: number;
  duration: number;
  radius: number;
  update(t: number, dt: number): void;
}

function createSporeCloudEffect(center: Vec2, radius: number): TransientEffect {
  const root = new THREE.Group();
  const y = heightAt(center.x, center.z);
  root.position.set(center.x, y, center.z);

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#6ecfb0',
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mistMat = new THREE.MeshBasicMaterial({
    color: '#3f9c7b',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerRing = new THREE.Mesh(buildRingGeometry(radius, 0.16, 48), ringMat);
  outerRing.position.y = 0.08;
  root.add(outerRing);

  const mistDisc = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.96, 36).rotateX(-Math.PI / 2), mistMat);
  mistDisc.position.y = 0.18;
  root.add(mistDisc);

  const upperMist = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.72, 28).rotateX(-Math.PI / 2), mistMat.clone());
  upperMist.position.y = 0.75;
  root.add(upperMist);

  // Drifting translucent green-turquoise spore orbs (no purple).
  const orbMat = new THREE.MeshBasicMaterial({
    color: '#9ce6c7',
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const orbs: { mesh: THREE.Mesh; angle: number; dist: number; speed: number; baseY: number }[] = [];
  const orbGeo = new THREE.SphereGeometry(0.085, 8, 6);
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + (i % 3) * 0.25;
    const dist = (0.25 + (i % 5) * 0.16) * radius;
    const mesh = new THREE.Mesh(orbGeo, orbMat);
    const baseY = 0.25 + (i % 4) * 0.25;
    mesh.position.set(Math.sin(angle) * dist, baseY, Math.cos(angle) * dist);
    root.add(mesh);
    orbs.push({ mesh, angle, dist, speed: 0.5 + (i % 3) * 0.25, baseY });
  }

  const duration = 2.1;
  return {
    kind: 'spore',
    root,
    age: 0,
    duration,
    radius,
    update(t) {
      const fadeIn = Math.min(1, t * 5);
      const fadeOut = Math.max(0, 1 - Math.max(0, (t - 0.35) / 0.65));
      const alpha = fadeIn * fadeOut;
      ringMat.opacity = 0.78 * alpha;
      mistMat.opacity = 0.32 * alpha;
      (upperMist.material as THREE.MeshBasicMaterial).opacity = 0.2 * alpha;
      orbMat.opacity = 0.9 * alpha;
      mistDisc.position.y = 0.16 + t * 0.45;
      upperMist.position.y = 0.65 + t * 0.9;
      outerRing.scale.setScalar(0.7 + Math.min(0.3, t * 1.1));
      for (const orb of orbs) {
        const a = orb.angle + t * orb.speed;
        orb.mesh.position.set(
          Math.sin(a) * orb.dist,
          orb.baseY + t * 1.45,
          Math.cos(a) * orb.dist,
        );
      }
    },
  };
}

function createExpandingWave(center: Vec2, color: string, accent: string, maxRadius: number, duration = 1.15): TransientEffect {
  const root = new THREE.Group();
  root.position.set(center.x, heightAt(center.x, center.z) + 0.12, center.z);

  const outerMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outer = new THREE.Mesh(buildRingGeometry(1, 0.12, 48), outerMat);
  const inner = new THREE.Mesh(buildRingGeometry(0.78, 0.08, 40), innerMat);
  inner.position.y = 0.18;
  root.add(outer, inner);

  return {
    kind: 'breath',
    root,
    age: 0,
    duration,
    radius: maxRadius,
    update(t) {
      const eased = 1 - (1 - t) * (1 - t);
      const scale = 0.45 + eased * maxRadius;
      outer.scale.setScalar(scale);
      inner.scale.setScalar(scale * 0.88);
      inner.position.y = 0.15 + eased * 1.15;
      outerMat.opacity = 0.88 * (1 - t);
      innerMat.opacity = 0.62 * (1 - t);
    },
  };
}

/* ---------- Manager ---------- */

export class CardEffectsManager {
  readonly root = new THREE.Group();
  private readonly plants = new Map<string, PlantVisual>();
  private readonly rootBinds = new Map<string, RootBindVisual>();
  private readonly transients: TransientEffect[] = [];

  // Targeting visuals: caster range circle + cursor ground ring.
  private readonly rangeMat = new THREE.MeshBasicMaterial({
    color: '#7cc7b2',
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly cursorMat = new THREE.MeshBasicMaterial({
    color: '#e5c676',
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly cursorFillMat = new THREE.MeshBasicMaterial({
    color: '#6ecfb0',
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private rangeMesh: THREE.Mesh | null = null;
  private rangeRadius = 0;
  private cursorGroup = new THREE.Group();
  private cursorRing: THREE.Mesh | null = null;
  private cursorFill: THREE.Mesh | null = null;
  private cursorRadius = 0;

  constructor() {
    this.cursorGroup.visible = false;
    this.root.add(this.cursorGroup);
  }

  syncPlants(entities: Entity[], time: number) {
    const alive = new Set<string>();
    for (const entity of entities) {
      if (!entity.tags.includes('plant')) continue;
      if ((entity.stats?.health ?? 0) <= 0) continue;
      alive.add(entity.id);
      const stage: 'seed' | 'sprout' = entity.type === 'lifeSprout' ? 'sprout' : 'seed';
      let visual = this.plants.get(entity.id);
      if (visual && visual.stage !== stage) {
        this.root.remove(visual.root);
        disposeGroup(visual.root);
        visual = undefined;
      }
      if (!visual) {
        const mesh = stage === 'sprout' ? createSproutMesh() : createSeedMesh();
        const baseY = heightAt(entity.position.x, entity.position.z);
        mesh.position.set(entity.position.x, baseY, entity.position.z);
        this.root.add(mesh);
        visual = { id: entity.id, stage, root: mesh, age: 0, baseY };
        this.plants.set(entity.id, visual);
      }
      visual.age += 0.016;
      const pop = Math.min(1, visual.age * 4);
      const bob = stage === 'sprout' ? Math.sin(time * 2.1 + visual.baseY) * 0.035 : 0;
      visual.root.position.set(entity.position.x, visual.baseY + bob, entity.position.z);
      visual.root.scale.setScalar(0.3 + 0.7 * pop);
      visual.root.rotation.y = Math.sin(time * 0.8 + entity.position.x) * 0.14;
    }

    for (const [id, visual] of this.plants.entries()) {
      if (!alive.has(id)) {
        this.root.remove(visual.root);
        disposeGroup(visual.root);
        this.plants.delete(id);
      }
    }
  }

  setRooted(targetId: string, active: boolean) {
    let entry = this.rootBinds.get(targetId);
    if (active && !entry) {
      const root = createRootBindMesh();
      this.root.add(root);
      entry = { targetId, root, progress: 0, active: true };
      this.rootBinds.set(targetId, entry);
    } else if (entry) {
      entry.active = active;
    }
  }

  spawnSporeCloud(center: Vec2, radius: number) {
    const fx = createSporeCloudEffect(center, radius);
    this.root.add(fx.root);
    this.transients.push(fx);
  }

  spawnBreathWave(center: Vec2) {
    const fx = createExpandingWave(center, '#e6c56f', '#78dcc0', 3.4, 1.15);
    this.root.add(fx.root);
    this.transients.push(fx);
  }

  spawnSummonRing(center: Vec2) {
    const fx = createExpandingWave(center, '#dfbe6d', '#6ac9b4', 2.2, 0.9);
    this.root.add(fx.root);
    this.transients.push(fx);
  }

  updateTargeting(casterPos: Vec2 | null, range: number, cursorPoint: Vec2 | null, footprintRadius: number, valid: boolean) {
    if (!casterPos || range <= 0) {
      if (this.rangeMesh) this.rangeMesh.visible = false;
      this.cursorGroup.visible = false;
      return;
    }
    if (!this.rangeMesh || Math.abs(this.rangeRadius - range) > 0.05) {
      if (this.rangeMesh) {
        this.root.remove(this.rangeMesh);
        this.rangeMesh.geometry.dispose();
      }
      this.rangeRadius = range;
      this.rangeMesh = new THREE.Mesh(buildRingGeometry(range, 0.1, 64), this.rangeMat);
      this.root.add(this.rangeMesh);
    }
    this.rangeMesh.visible = true;
    this.rangeMesh.position.set(casterPos.x, heightAt(casterPos.x, casterPos.z) + 0.08, casterPos.z);

    if (!cursorPoint || footprintRadius <= 0) {
      this.cursorGroup.visible = false;
      return;
    }
    if (!this.cursorRing || !this.cursorFill || Math.abs(this.cursorRadius - footprintRadius) > 0.05) {
      if (this.cursorRing) {
        this.cursorGroup.remove(this.cursorRing);
        this.cursorRing.geometry.dispose();
      }
      if (this.cursorFill) {
        this.cursorGroup.remove(this.cursorFill);
        this.cursorFill.geometry.dispose();
      }
      this.cursorRadius = footprintRadius;
      this.cursorRing = new THREE.Mesh(buildRingGeometry(footprintRadius, 0.09, 40), this.cursorMat);
      this.cursorFill = new THREE.Mesh(new THREE.CircleGeometry(footprintRadius, 36).rotateX(-Math.PI / 2), this.cursorFillMat);
      this.cursorGroup.add(this.cursorFill, this.cursorRing);
    }
    this.cursorMat.color.set(valid ? '#74dbc0' : '#d6735a');
    this.cursorFillMat.color.set(valid ? '#58c0a2' : '#c95c44');
    this.cursorGroup.visible = true;
    this.cursorGroup.position.set(cursorPoint.x, heightAt(cursorPoint.x, cursorPoint.z) + 0.1, cursorPoint.z);
  }

  hideTargeting() {
    if (this.rangeMesh) this.rangeMesh.visible = false;
    this.cursorGroup.visible = false;
  }

  update(dt: number, getEntityPos: (id: string) => Vec2 | null) {
    // Update root binds (grow up when active, retract when expired).
    for (const [id, entry] of this.rootBinds.entries()) {
      const pos = getEntityPos(id);
      if (!pos) {
        this.root.remove(entry.root);
        disposeGroup(entry.root);
        this.rootBinds.delete(id);
        continue;
      }
      entry.progress = entry.active ? Math.min(1, entry.progress + dt * 4.5) : Math.max(0, entry.progress - dt * 3.5);
      entry.root.position.set(pos.x, heightAt(pos.x, pos.z) + 0.02, pos.z);
      entry.root.scale.set(1, Math.max(0.01, entry.progress), 1);
      if (!entry.active && entry.progress <= 0.01) {
        this.root.remove(entry.root);
        disposeGroup(entry.root);
        this.rootBinds.delete(id);
      }
    }

    // Update transient effects.
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const fx = this.transients[i]!;
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      fx.update(t, dt);
      if (fx.age >= fx.duration) {
        this.root.remove(fx.root);
        disposeGroup(fx.root);
        this.transients.splice(i, 1);
      }
    }
  }

  clearDynamic() {
    for (const visual of this.plants.values()) {
      this.root.remove(visual.root);
      disposeGroup(visual.root);
    }
    this.plants.clear();
    for (const entry of this.rootBinds.values()) {
      this.root.remove(entry.root);
      disposeGroup(entry.root);
    }
    this.rootBinds.clear();
    for (const fx of this.transients) {
      this.root.remove(fx.root);
      disposeGroup(fx.root);
    }
    this.transients.length = 0;
    this.hideTargeting();
  }

  dispose() {
    this.clearDynamic();
    if (this.rangeMesh) this.rangeMesh.geometry.dispose();
    if (this.cursorRing) this.cursorRing.geometry.dispose();
    if (this.cursorFill) this.cursorFill.geometry.dispose();
    this.rangeMat.dispose();
    this.cursorMat.dispose();
    this.cursorFillMat.dispose();
  }
}
