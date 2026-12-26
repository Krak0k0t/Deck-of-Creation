import type * as THREE from 'three';
import type { ArenaSystem } from '../game/arena/ArenaSystem';
import type { QualityProfile } from '../settings/quality';
import type { MaterialFactory, SharedUniforms } from './materials';
import type { TextureLibrary } from './textures/library';

/** Everything a scene-building module may need. */
export interface BuildContext {
  arena: ArenaSystem;
  textures: TextureLibrary;
  materials: MaterialFactory;
  shared: SharedUniforms;
  profile: QualityProfile;
}

/** A built piece of the world with optional per-frame animation and quality switching. */
export interface SceneElement {
  root: THREE.Object3D;
  update?(dt: number, time: number, camera: THREE.Camera): void;
  applyQuality?(profile: QualityProfile): void;
}
