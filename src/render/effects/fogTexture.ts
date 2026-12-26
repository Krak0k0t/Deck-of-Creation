/** Smoothly blends the exploration grid into a texture sampled by materials. */
import * as THREE from 'three';
import { FOG_SIZE, type FogOfWar } from '../../game/arena/FogOfWar';

export class FogTexture {
  private readonly data = new Uint8Array(FOG_SIZE * FOG_SIZE);
  private readonly target = new Uint8Array(FOG_SIZE * FOG_SIZE);
  readonly texture: THREE.DataTexture;
  private settling = true;

  constructor() {
    this.texture = new THREE.DataTexture(this.data, FOG_SIZE, FOG_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** Call when the model changes; `instant` skips the reveal animation. */
  sync(fog: FogOfWar, instant = false) {
    for (let i = 0; i < this.target.length; i++) {
      this.target[i] = Math.max(fog.visible[i]!, fog.explored[i]! * 0.6);
    }
    if (instant) this.data.set(this.target);
    this.settling = true;
    this.texture.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.settling) return;
    const step = Math.max(1, Math.round(dt * 520));
    let changed = false;
    for (let i = 0; i < this.data.length; i++) {
      const delta = this.target[i]! - this.data[i]!;
      if (!delta) continue;
      this.data[i]! += Math.max(-step, Math.min(step, delta));
      changed = true;
    }
    this.settling = changed;
    if (changed) this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}
