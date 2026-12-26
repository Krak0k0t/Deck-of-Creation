import type * as THREE from 'three';
import type { QualityProfile } from '../../settings/quality';
import type { HighlightUniform } from '../materials';

export interface CharacterState {
  time: number;
  dt: number;
  moving: boolean;
  speed: number;
  /** Progress 0..1 of a jump in the air, or null on the ground. */
  jump: number | null;
  /** World point the head should turn toward. */
  look: THREE.Vector3 | null;
}

export interface CharacterView {
  /** The scene places and rotates this group; animation happens inside it. */
  root: THREE.Group;
  highlight: HighlightUniform;
  height: number;
  radius: number;
  update(state: CharacterState): void;
  /** Play the landing squash. */
  land(): void;
  applyQuality(profile: QualityProfile): void;
}

/** Squash & stretch envelope shared by every character. */
export function squashStretch(jump: number | null, landing: number): [number, number] {
  let y = 1;
  if (jump !== null) {
    if (jump < 0.12) y = 0.84 + (jump / 0.12) * 0.1;
    else if (jump < 0.5) y = 0.94 + Math.sin(((jump - 0.12) / 0.38) * Math.PI) * 0.16;
    else y = 1 + Math.sin(((jump - 0.5) / 0.5) * Math.PI) * 0.06;
  } else if (landing > 0) {
    y = 1 - Math.sin(landing * Math.PI) * 0.2;
  }
  return [1 / Math.sqrt(y), y];
}
