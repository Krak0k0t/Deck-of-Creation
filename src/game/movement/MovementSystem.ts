/**
 * Ground movement: A* pathfinding for click/tap orders, direct steering for
 * keyboard input and a parabolic jump. Independent of rendering.
 */
import { wrapAngle, type Vec2 } from '../core/math';

export interface Walkability {
  /** Static terrain and fixed obstacles only (safe to cache). */
  isWalkable(x: number, z: number, agentRadius: number): boolean;
  /** Live dynamic occupancy check (e.g. creatures); never cached. */
  isBlockedDynamic?(x: number, z: number, agentRadius: number, excludeId?: string): boolean;
}

export interface Jump {
  elapsed: number;
  duration: number;
  height: number;
}

export interface MotionState {
  speed: number;
  path: Vec2[];
  direction: Vec2 | null;
  moving: boolean;
  jump: Jump | null;
}

export interface Mover {
  id?: string;
  position: Vec2;
  facing: number;
  radius: number;
  motion: MotionState;
}

export const createMotion = (speed: number): MotionState => ({
  speed,
  path: [],
  direction: null,
  moving: false,
  jump: null,
});

export const JUMP_DURATION = 0.72;
export const JUMP_HEIGHT = 1.25;

/** Height above ground for the current jump frame. */
export function jumpOffset(motion: MotionState) {
  if (!motion.jump) return 0;
  const t = motion.jump.elapsed / motion.jump.duration;
  return 4 * motion.jump.height * t * (1 - t);
}

const CELL = 0.75;
const HALF_CELLS = 60;
const GRID = HALF_CELLS * 2 + 1;
const toCell = (v: number) => Math.round(v / CELL) + HALF_CELLS;
const toWorld = (c: number) => (c - HALF_CELLS) * CELL;

class MinHeap {
  private items: { key: number; score: number }[] = [];
  get size() {
    return this.items.length;
  }
  push(key: number, score: number) {
    const items = this.items;
    items.push({ key, score });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent]!.score <= items[i]!.score) break;
      [items[parent], items[i]] = [items[i]!, items[parent]!];
      i = parent;
    }
  }
  pop() {
    const items = this.items;
    const top = items[0]!;
    const last = items.pop()!;
    if (items.length) {
      items[0] = last;
      let i = 0;
      for (;;) {
        let best = i;
        for (const child of [2 * i + 1, 2 * i + 2]) {
          if (child < items.length && items[child]!.score < items[best]!.score) best = child;
        }
        if (best === i) break;
        [items[best], items[i]] = [items[i]!, items[best]!];
        i = best;
      }
    }
    return top.key;
  }
}

export class MovementSystem {
  private cache = new Map<number, Int8Array>();

  constructor(private readonly world: Walkability) {}

  private isFree(x: number, z: number, radius: number, excludeId?: string) {
    return this.world.isWalkable(x, z, radius) && !this.world.isBlockedDynamic?.(x, z, radius, excludeId);
  }

  private staticWalkableCell(cx: number, cz: number, radius: number) {
    if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return false;
    const radiusKey = Math.round(radius * 100);
    let grid = this.cache.get(radiusKey);
    if (!grid) {
      grid = new Int8Array(GRID * GRID);
      this.cache.set(radiusKey, grid);
    }
    const index = cz * GRID + cx;
    if (grid[index] === 0) grid[index] = this.world.isWalkable(toWorld(cx), toWorld(cz), radius) ? 1 : -1;
    return grid[index] === 1;
  }

  private walkableCell(cx: number, cz: number, radius: number, excludeId?: string) {
    if (!this.staticWalkableCell(cx, cz, radius)) return false;
    return !this.world.isBlockedDynamic?.(toWorld(cx), toWorld(cz), radius, excludeId);
  }

  private lineClear(from: Vec2, to: Vec2, radius: number, excludeId?: string) {
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const steps = Math.ceil(length / 0.3);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!this.isFree(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, radius, excludeId)) return false;
    }
    return true;
  }

  private nearestWalkableCell(point: Vec2, radius: number, excludeId?: string): [number, number] | null {
    const cx = toCell(point.x);
    const cz = toCell(point.z);
    for (let ring = 0; ring <= 6; ring++) {
      let best: [number, number] | null = null;
      let bestDistance = Infinity;
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          if (!this.walkableCell(cx + dx, cz + dz, radius, excludeId)) continue;
          const d = Math.hypot(toWorld(cx + dx) - point.x, toWorld(cz + dz) - point.z);
          if (d < bestDistance) {
            bestDistance = d;
            best = [cx + dx, cz + dz];
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Waypoints from `from` to the walkable point nearest `target`, or null. */
  findPath(from: Vec2, target: Vec2, radius: number, excludeId?: string): Vec2[] | null {
    const start = this.nearestWalkableCell(from, radius, excludeId);
    const goal = this.nearestWalkableCell(target, radius, excludeId);
    if (!start || !goal) return null;

    const end = this.isFree(target.x, target.z, radius, excludeId)
      ? target
      : { x: toWorld(goal[0]), z: toWorld(goal[1]) };
    if (this.lineClear(from, end, radius, excludeId)) return [end];

    const goalKey = goal[1] * GRID + goal[0];
    const startKey = start[1] * GRID + start[0];
    const cost = new Float32Array(GRID * GRID).fill(Infinity);
    const parent = new Int32Array(GRID * GRID).fill(-1);
    const closed = new Uint8Array(GRID * GRID);
    const heuristic = (cx: number, cz: number) => {
      const dx = Math.abs(cx - goal[0]);
      const dz = Math.abs(cz - goal[1]);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    const open = new MinHeap();
    cost[startKey] = 0;
    open.push(startKey, heuristic(start[0], start[1]));

    while (open.size) {
      const key = open.pop();
      if (key === goalKey) break;
      if (closed[key]) continue;
      closed[key] = 1;
      const cx = key % GRID;
      const cz = Math.floor(key / GRID);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.walkableCell(nx, nz, radius, excludeId)) continue;
          if (dx && dz && (!this.walkableCell(cx + dx, cz, radius, excludeId) || !this.walkableCell(cx, cz + dz, radius, excludeId))) continue;
          const nextKey = nz * GRID + nx;
          const nextCost = cost[key]! + (dx && dz ? Math.SQRT2 : 1);
          if (nextCost < cost[nextKey]!) {
            cost[nextKey] = nextCost;
            parent[nextKey] = key;
            open.push(nextKey, nextCost + heuristic(nx, nz));
          }
        }
      }
    }
    if (parent[goalKey] === -1 && goalKey !== startKey) return null;

    const cells: Vec2[] = [end];
    for (let key = parent[goalKey]!; key !== -1 && key !== startKey; key = parent[key]!) {
      cells.unshift({ x: toWorld(key % GRID), z: toWorld(Math.floor(key / GRID)) });
    }

    // String pulling: keep only the corners that cannot be skipped.
    const path: Vec2[] = [];
    let anchor = from;
    for (let i = 0; i < cells.length; i++) {
      const next = cells[i + 1];
      if (next && this.lineClear(anchor, next, radius, excludeId)) continue;
      path.push(cells[i]!);
      anchor = cells[i]!;
    }
    return path;
  }

  orderMove(mover: Mover, target: Vec2): boolean {
    const path = this.findPath(mover.position, target, mover.radius, mover.id);
    if (!path) return false;
    mover.motion.path = path;
    return true;
  }

  setDirection(mover: Mover, direction: Vec2 | null) {
    mover.motion.direction = direction;
    if (direction) mover.motion.path = [];
  }

  stop(mover: Mover) {
    mover.motion.path = [];
    mover.motion.direction = null;
  }

  jump(mover: Mover): boolean {
    if (mover.motion.jump) return false;
    mover.motion.jump = { elapsed: 0, duration: JUMP_DURATION, height: JUMP_HEIGHT };
    return true;
  }

  private tryStep(mover: Mover, dx: number, dz: number) {
    const { x, z } = mover.position;
    const free = (px: number, pz: number) => this.isFree(px, pz, mover.radius, mover.id);
    if (free(x + dx, z + dz)) mover.position = { x: x + dx, z: z + dz };
    else if (dx && free(x + dx, z)) mover.position = { x: x + dx, z };
    else if (dz && free(x, z + dz)) mover.position = { x, z: z + dz };
    else return false;
    return true;
  }

  private face(mover: Mover, dx: number, dz: number, dt: number) {
    if (Math.hypot(dx, dz) < 1e-6) return;
    const target = Math.atan2(dx, dz);
    const delta = wrapAngle(target - mover.facing);
    const maxTurn = 14 * dt;
    mover.facing = wrapAngle(mover.facing + Math.max(-maxTurn, Math.min(maxTurn, delta)));
  }

  /** Advances one frame; returns true when a jump lands during it. */
  update(mover: Mover, dt: number): boolean {
    const motion = mover.motion;
    let landed = false;
    if (motion.jump) {
      motion.jump.elapsed += dt;
      if (motion.jump.elapsed >= motion.jump.duration) {
        motion.jump = null;
        landed = true;
      }
    }

    let moved = false;
    let budget = motion.speed * dt;
    if (motion.direction) {
      const length = Math.hypot(motion.direction.x, motion.direction.z);
      if (length > 1e-3) {
        const dx = (motion.direction.x / length) * budget;
        const dz = (motion.direction.z / length) * budget;
        this.face(mover, dx, dz, dt);
        moved = this.tryStep(mover, dx, dz);
      }
    } else {
      while (motion.path.length && budget > 1e-5) {
        const next = motion.path[0]!;
        const dx = next.x - mover.position.x;
        const dz = next.z - mover.position.z;
        const length = Math.hypot(dx, dz);
        const step = Math.min(length, budget);
        if (length > 1e-4) {
          this.face(mover, dx, dz, dt);
          if (!this.tryStep(mover, (dx / length) * step, (dz / length) * step)) {
            motion.path = [];
            break;
          }
          moved = true;
        }
        budget -= step;
        if (length - step < 0.05) motion.path.shift();
      }
    }
    motion.moving = moved;
    return landed;
  }
}
