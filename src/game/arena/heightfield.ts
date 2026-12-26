/** Pure terrain function shared by movement rules and the terrain mesh. */
import { distanceToSegment, lerp, smoothstep, wrapAngle, type Vec2 } from '../core/math';
import { fbm } from '../core/random';
import {
  ENEMY_SPAWN,
  FORD,
  HILLS,
  PLAYER_SPAWN,
  POND,
  STREAM_BANK,
  STREAM_HALF_WIDTH,
  STREAM_PATH,
  VISTA_DIRECTION,
} from './layout';

const SEED = 1207;

const segmentLengths = STREAM_PATH.slice(1).map((point, i) => {
  const previous = STREAM_PATH[i]!;
  return Math.hypot(point.x - previous.x, point.z - previous.z);
});
const streamLength = segmentLengths.reduce((sum, length) => sum + length, 0);

/** Distance to the stream centreline and the 0..1 position along it. */
export function streamInfo(x: number, z: number) {
  let best = Infinity;
  let progress = 0;
  let travelled = 0;
  for (let i = 0; i < segmentLengths.length; i++) {
    const hit = distanceToSegment({ x, z }, STREAM_PATH[i]!, STREAM_PATH[i + 1]!);
    if (hit.distance < best) {
      best = hit.distance;
      progress = (travelled + hit.t * segmentLengths[i]!) / streamLength;
    }
    travelled += segmentLengths[i]!;
  }
  return { distance: best, progress };
}

export const streamWaterLevel = (progress: number) => lerp(0.05, -0.65, progress);

function rawTerrain(x: number, z: number) {
  const rolling = (fbm(x / 17, z / 17, SEED, 4) - 0.5) * 2.6;
  const detail = (fbm(x / 4.5, z / 4.5, SEED + 3, 2) - 0.5) * 0.32;
  let h = rolling + detail;

  for (const hill of HILLS) {
    const d = Math.hypot(x - hill.x, z - hill.z);
    if (d < hill.radius) h += hill.height * (1 - smoothstep(hill.plateau, hill.radius, d));
  }

  // Valley walls rise around the play area but stay low toward the vista.
  const r = Math.hypot(x, z);
  if (r > 44) {
    const off = Math.abs(wrapAngle(Math.atan2(x, z) - VISTA_DIRECTION));
    const openness = smoothstep(0.3, 1.0, off);
    const rise = smoothstep(44, 82, r) * (3 + 17 * fbm(x / 34, z / 34, SEED + 9, 3));
    h += rise * lerp(0.12, 1, openness);
  }
  return h;
}

const flattenPads = [PLAYER_SPAWN, ENEMY_SPAWN].map((spawn) => ({
  ...spawn,
  height: rawTerrain(spawn.x, spawn.z),
}));

export function heightAt(x: number, z: number) {
  let h = rawTerrain(x, z);

  for (const pad of flattenPads) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < 7) h = lerp(h, pad.height, 1 - smoothstep(3, 7, d));
  }

  const stream = streamInfo(x, z);
  if (stream.distance < STREAM_HALF_WIDTH + STREAM_BANK) {
    const water = streamWaterLevel(stream.progress);
    const fordFactor = 1 - smoothstep(FORD.radius * 0.55, FORD.radius, Math.hypot(x - FORD.x, z - FORD.z));
    const bed = lerp(water - 0.65, water - 0.18, fordFactor);
    const profile = lerp(bed, water + 0.25, smoothstep(0.6, STREAM_HALF_WIDTH + 0.9, stream.distance));
    const blend = 1 - smoothstep(STREAM_HALF_WIDTH + 0.6, STREAM_HALF_WIDTH + STREAM_BANK, stream.distance);
    h = lerp(h, profile, blend);
  }

  const pondDistance = Math.hypot(x - POND.x, z - POND.z);
  if (pondDistance < POND.radius + 4) {
    h = lerp(h, POND.waterLevel + 0.45, 1 - smoothstep(POND.radius - 0.5, POND.radius + 4, pondDistance));
    h -= (1 - smoothstep(2.2, POND.radius - 0.2, pondDistance)) * 1.45;
  }
  return h;
}

/** Water surface height at a point, or null on dry land. */
export function waterLevelAt(x: number, z: number): number | null {
  if (Math.hypot(x - POND.x, z - POND.z) < POND.radius) return POND.waterLevel;
  const stream = streamInfo(x, z);
  if (stream.distance < STREAM_HALF_WIDTH + 1.4) return streamWaterLevel(stream.progress);
  return null;
}

export function waterDepthAt(x: number, z: number) {
  const level = waterLevelAt(x, z);
  return level === null ? 0 : Math.max(0, level - heightAt(x, z));
}

export function slopeAt(x: number, z: number, step = 0.4) {
  const dx = (heightAt(x + step, z) - heightAt(x - step, z)) / (2 * step);
  const dz = (heightAt(x, z + step) - heightAt(x, z - step)) / (2 * step);
  return Math.hypot(dx, dz);
}

export function normalAt(x: number, z: number, step = 0.5): [number, number, number] {
  const dx = (heightAt(x + step, z) - heightAt(x - step, z)) / (2 * step);
  const dz = (heightAt(x, z + step) - heightAt(x, z - step)) / (2 * step);
  const length = Math.hypot(dx, 1, dz);
  return [-dx / length, 1 / length, -dz / length];
}

export function pointDistanceToPath(point: Vec2, path: readonly Vec2[]) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    best = Math.min(best, distanceToSegment(point, path[i]!, path[i + 1]!).distance);
  }
  return best;
}
