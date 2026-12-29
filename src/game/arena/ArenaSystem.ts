import { distance, type Vec2 } from '../core/math';
import { createRandom } from '../core/random';
import { heightAt, pointDistanceToPath, slopeAt, streamInfo, waterDepthAt } from './heightfield';
import {
  AUTHORED_OBJECTS,
  ENEMY_SPAWN,
  PLAY_RADIUS,
  PLAYER_SPAWN,
  POND,
  POSITION_MARKERS,
  STREAM_HALF_WIDTH,
  TRAILS,
  type ArenaObject,
  type ObjectKind,
} from './layout';

export const MAX_WALKABLE_SLOPE = 0.95;
export const MAX_WADE_DEPTH = 0.36;

export type ElevationLevel = 'low' | 'ground' | 'high';

function buildObjects(seed: number): ArenaObject[] {
  const objects: ArenaObject[] = [];
  const counters = new Map<ObjectKind, number>();
  const push = (object: Omit<ArenaObject, 'id'>) => {
    const index = (counters.get(object.kind) ?? 0) + 1;
    counters.set(object.kind, index);
    objects.push({ id: `${object.kind}-${index}`, ...object });
  };

  for (const item of AUTHORED_OBJECTS) {
    push({ rotation: 0, scale: 1, blocksMovement: true, ...item });
  }

  const random = createRandom(seed);
  const isFree = (p: Vec2, radius: number) =>
    distance(p, PLAYER_SPAWN) > 7 + radius &&
    distance(p, ENEMY_SPAWN) > 6 + radius &&
    POSITION_MARKERS.every((marker) => distance(p, marker) > 2.2 + radius) &&
    TRAILS.every((trail) => pointDistanceToPath(p, trail) > 2.2 + radius) &&
    streamInfo(p.x, p.z).distance > STREAM_HALF_WIDTH + 1.2 + radius &&
    distance(p, POND) > POND.radius + 0.8 + radius &&
    objects.every((other) => distance(p, other) > other.radius + radius + 0.9);

  const scatter = (
    kind: ObjectKind,
    count: number,
    ring: [number, number],
    radius: [number, number],
    scaleFor: (r: number) => number,
  ) => {
    let placed = 0;
    for (let attempt = 0; attempt < count * 40 && placed < count; attempt++) {
      const angle = random.range(0, Math.PI * 2);
      const r = Math.sqrt(random.range(ring[0] ** 2, ring[1] ** 2));
      const p = { x: Math.sin(angle) * r, z: Math.cos(angle) * r };
      const size = random.range(radius[0], radius[1]);
      if (!isFree(p, size)) continue;
      push({
        kind,
        x: p.x,
        z: p.z,
        radius: size,
        rotation: random.range(0, Math.PI * 2),
        scale: scaleFor(size),
        blocksMovement: true,
      });
      placed++;
    }
  };

  scatter('rock', 30, [6, 40], [0.45, 1.15], (r) => r);
  scatter('pine', 56, [27, PLAY_RADIUS + 1], [0.55, 0.85], () => random.range(0.75, 1.3));
  scatter('birch', 6, [14, 30], [0.45, 0.6], () => random.range(0.8, 1.1));
  return objects;
}

export class ArenaSystem {
  readonly objects: ArenaObject[];
  private readonly blockers: ArenaObject[];

  constructor(seed = 20260) {
    this.objects = buildObjects(seed);
    this.blockers = this.objects.filter((object) => object.blocksMovement);
  }

  heightAt(x: number, z: number) {
    return heightAt(x, z);
  }

  isWalkable(x: number, z: number, agentRadius: number) {
    if (Math.hypot(x, z) > PLAY_RADIUS) return false;
    if (waterDepthAt(x, z) > MAX_WADE_DEPTH) return false;
    if (slopeAt(x, z) > MAX_WALKABLE_SLOPE) return false;
    return !this.blockerAt(x, z, agentRadius);
  }

  blockerAt(x: number, z: number, agentRadius: number): ArenaObject | null {
    for (const object of this.blockers) {
      const reach = object.radius + agentRadius;
      const dx = x - object.x;
      const dz = z - object.z;
      if (dx * dx + dz * dz < reach * reach) return object;
    }
    return null;
  }

  elevationAt(x: number, z: number): ElevationLevel {
    const h = heightAt(x, z);
    if (h > 2) return 'high';
    if (h < -0.6) return 'low';
    return 'ground';
  }

  hasLineOfSight(from: Vec2, to: Vec2): boolean {
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length < 1e-3) return true;
    const steps = Math.max(2, Math.ceil(length / 0.25));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      for (const object of this.blockers) {
        if (object.radius <= 0.4) continue;
        const dx = x - object.x;
        const dz = z - object.z;
        if (dx * dx + dz * dz < object.radius * object.radius) return false;
      }
    }
    return true;
  }

  getObject(id: string) {
    return this.objects.find((object) => object.id === id);
  }
}
