/**
 * Exploration grid over the play area. `visible` is what the hero sees now,
 * `explored` remembers everything seen before.
 */
import { smoothstep } from '../core/math';

export const FOG_SIZE = 96;
export const FOG_HALF_EXTENT = 48;
export const SIGHT_RADIUS = 15;
const CELL = (FOG_HALF_EXTENT * 2) / FOG_SIZE;

export class FogOfWar {
  readonly visible = new Uint8Array(FOG_SIZE * FOG_SIZE);
  readonly explored = new Uint8Array(FOG_SIZE * FOG_SIZE);

  reveal(x: number, z: number, radius = SIGHT_RADIUS) {
    this.visible.fill(0);
    const min = (v: number) => Math.max(0, Math.floor((v - radius + FOG_HALF_EXTENT) / CELL));
    const max = (v: number) => Math.min(FOG_SIZE - 1, Math.ceil((v + radius + FOG_HALF_EXTENT) / CELL));
    for (let row = min(z); row <= max(z); row++) {
      const wz = (row + 0.5) * CELL - FOG_HALF_EXTENT;
      for (let column = min(x); column <= max(x); column++) {
        const wx = (column + 0.5) * CELL - FOG_HALF_EXTENT;
        const strength = Math.round(255 * (1 - smoothstep(radius * 0.72, radius, Math.hypot(wx - x, wz - z))));
        const index = row * FOG_SIZE + column;
        this.visible[index] = strength;
        if (strength > this.explored[index]!) this.explored[index] = strength;
      }
    }
  }

  isExplored(x: number, z: number) {
    const column = Math.floor((x + FOG_HALF_EXTENT) / CELL);
    const row = Math.floor((z + FOG_HALF_EXTENT) / CELL);
    if (column < 0 || row < 0 || column >= FOG_SIZE || row >= FOG_SIZE) return false;
    return this.explored[row * FOG_SIZE + column]! > 127;
  }

  /** Explored cells as a base64 bitset for save games. */
  serialize(): string {
    const bytes = new Uint8Array(Math.ceil(this.explored.length / 8));
    this.explored.forEach((value, i) => {
      if (value > 127) bytes[i >> 3]! |= 1 << (i & 7);
    });
    return btoa(String.fromCharCode(...bytes));
  }

  restore(encoded: string) {
    let binary = '';
    try {
      binary = atob(encoded);
    } catch {
      return;
    }
    for (let i = 0; i < this.explored.length; i++) {
      if ((binary.charCodeAt(i >> 3) >> (i & 7)) & 1) this.explored[i] = 255;
    }
  }
}
