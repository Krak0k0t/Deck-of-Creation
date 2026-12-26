/**
 * Hand-authored geography of the Elder Vale arena (Chapter 1_1).
 * World units are metres, Y is up, -Z is "north".
 * Game logic (walkability) and rendering read this same data.
 */
import type { Vec2 } from '../core/math';

export type ObjectKind =
  | 'elderOak'
  | 'pine'
  | 'birch'
  | 'deadTree'
  | 'boulder'
  | 'rock'
  | 'ruin'
  | 'standingStone'
  | 'wagon'
  | 'torch'
  | 'brazier'
  | 'thorns'
  | 'totem'
  | 'mushrooms'
  | 'dewPlant'
  | 'moonSpring';

export interface ArenaObject {
  id: string;
  kind: ObjectKind;
  x: number;
  z: number;
  /** Collision / selection radius in metres. */
  radius: number;
  rotation: number;
  scale: number;
  blocksMovement: boolean;
}

export interface Hill extends Vec2 {
  radius: number;
  plateau: number;
  height: number;
}

export type MarkerSide = 'player' | 'enemy' | 'neutral';

export interface PositionMarker extends Vec2 {
  id: string;
  side: MarkerSide;
}

export const PLAY_RADIUS = 42;
export const WORLD_HALF_SIZE = 140;

export const PLAYER_SPAWN: Vec2 = { x: -19, z: 17 };
export const ENEMY_SPAWN: Vec2 = { x: 19, z: -17 };

/** Stream centreline, flowing from north-west to south-east. */
export const STREAM_PATH: Vec2[] = [
  { x: -90, z: -86 },
  { x: -48, z: -48 },
  { x: -24, z: -27 },
  { x: -10, z: -12 },
  { x: 0, z: 0 },
  { x: 9, z: 13 },
  { x: 22, z: 26 },
  { x: 44, z: 42 },
  { x: 90, z: 80 },
];
export const STREAM_HALF_WIDTH = 1.9;
export const STREAM_BANK = 3.6;

/** Worn dirt trails, painted into the terrain and kept clear of obstacles. */
export const TRAILS: Vec2[][] = [
  [
    { x: -19, z: 17 },
    { x: -11, z: 11 },
    { x: -5, z: 4.5 },
    { x: 0.5, z: 0.5 },
    { x: 6.5, z: -4.5 },
    { x: 12, z: -12 },
    { x: 19, z: -17 },
  ],
  [
    { x: -5, z: 4.5 },
    { x: 2, z: 9 },
    { x: 11, z: 12 },
    { x: 18, z: 12 },
  ],
  [
    { x: -19, z: 17 },
    { x: -22, z: 22 },
    { x: -24, z: 30 },
    { x: -28, z: 46 },
  ],
];

/** Shallow crossing on the direct line between the two camps. */
export const FORD: Vec2 & { radius: number } = { x: 0.5, z: 0.5, radius: 4.2 };

export const POND = { x: -25, z: -5, radius: 7, waterLevel: -0.38 };

export const HILLS: Hill[] = [
  { x: 19, z: 13, radius: 17, plateau: 6, height: 5.2 },
  { x: -6, z: -25, radius: 12, plateau: 3.5, height: 3.1 },
  { x: -33, z: 2, radius: 10, plateau: 2, height: 2.4 },
  { x: 31, z: -32, radius: 12, plateau: 3, height: 3.4 },
];

/** Direction (radians, atan2(x, z)) in which the valley opens toward the horizon. */
export const VISTA_DIRECTION = Math.atan2(0.72, -0.69);

export const POSITION_MARKERS: PositionMarker[] = [
  { id: 'marker-p1', side: 'player', x: -13.5, z: 15 },
  { id: 'marker-p2', side: 'player', x: -18.5, z: 10 },
  { id: 'marker-p3', side: 'player', x: -12.5, z: 21 },
  { id: 'marker-n1', side: 'neutral', x: -5.5, z: 8.5 },
  { id: 'marker-n2', side: 'neutral', x: 7.5, z: -5 },
  { id: 'marker-e1', side: 'enemy', x: 13.5, z: -15 },
  { id: 'marker-e2', side: 'enemy', x: 18.5, z: -10 },
  { id: 'marker-e3', side: 'enemy', x: 12.5, z: -21 },
];

type AuthoredObject = Omit<ArenaObject, 'id' | 'rotation' | 'scale' | 'blocksMovement'> &
  Partial<Pick<ArenaObject, 'rotation' | 'scale' | 'blocksMovement'>>;

/** Hand-placed landmarks and interactive objects. Order defines their stable ids. */
export const AUTHORED_OBJECTS: AuthoredObject[] = [
  { kind: 'elderOak', x: -29.5, z: 8.5, radius: 2.3 },
  { kind: 'moonSpring', x: POND.x, z: POND.z, radius: 5, blocksMovement: false },
  { kind: 'mushrooms', x: -15.5, z: -1.5, radius: 1.3 },
  { kind: 'dewPlant', x: -3, z: 16.5, radius: 1.0 },
  { kind: 'boulder', x: -7.5, z: 5.5, radius: 1.9, scale: 1.9, rotation: 0.6 },
  { kind: 'standingStone', x: 17, z: 11.5, radius: 0.9, rotation: 0.3, scale: 1.15 },
  { kind: 'standingStone', x: 21.5, z: 14, radius: 0.8, rotation: -0.5, scale: 0.95 },
  { kind: 'standingStone', x: 19.5, z: 8, radius: 0.7, rotation: 1.9, scale: 0.7 },
  { kind: 'ruin', x: -9, z: -24, radius: 1.4, rotation: 0.35 },
  { kind: 'ruin', x: -5.6, z: -25.3, radius: 1.4, rotation: 0.4 },
  { kind: 'ruin', x: -2.2, z: -26.4, radius: 1.2, rotation: 0.3 },
  { kind: 'wagon', x: -23, z: 24.5, radius: 1.9, rotation: 0.9 },
  { kind: 'torch', x: -22.5, z: 14, radius: 0.35 },
  { kind: 'torch', x: -15.5, z: 20.5, radius: 0.35 },
  { kind: 'torch', x: -4.6, z: 4.2, radius: 0.35 },
  { kind: 'brazier', x: 22.8, z: -15.2, radius: 0.6 },
  { kind: 'brazier', x: 16.5, z: -21.5, radius: 0.6 },
  { kind: 'totem', x: 24, z: -22, radius: 0.9, rotation: -0.8 },
  { kind: 'thorns', x: 26.5, z: -13, radius: 1.5 },
  { kind: 'thorns', x: 14.5, z: -27, radius: 1.6 },
  { kind: 'thorns', x: 28.5, z: -20.5, radius: 1.2 },
  { kind: 'deadTree', x: 27.5, z: -27, radius: 1.0 },
  { kind: 'deadTree', x: 30.5, z: -9, radius: 0.9 },
  { kind: 'birch', x: -31, z: -12, radius: 0.6 },
  { kind: 'birch', x: -20.5, z: -13.5, radius: 0.6 },
  { kind: 'birch', x: -33, z: -3, radius: 0.6 },
];
