/** Rising canvas-text sprites for turn changes and later combat numbers. */
import * as THREE from 'three';

interface Entry {
  sprite: THREE.Sprite;
  age: number;
}

export class FloatingText {
  readonly root = new THREE.Group();
  private entries: Entry[] = [];

  spawn(text: string, position: THREE.Vector3, color = '#ffe3a3', size = 0.55) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    const font = "700 64px Cinzel, Merriweather, 'Noto Naskh Arabic', 'Noto Serif SC', 'Noto Serif JP', serif";
    context.font = font;
    canvas.width = Math.ceil(context.measureText(text).width) + 32;
    canvas.height = 96;
    context.font = font;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 8;
    context.strokeStyle = 'rgba(20, 12, 30, 0.85)';
    context.strokeText(text, canvas.width / 2, 52);
    context.fillStyle = color;
    context.fillText(text, canvas.width / 2, 52);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, fog: false }));
    sprite.scale.set((size * canvas.width) / canvas.height, size, 1);
    sprite.position.copy(position);
    sprite.renderOrder = 10;
    this.root.add(sprite);
    this.entries.push({ sprite, age: 0 });
  }

  update(dt: number) {
    this.entries = this.entries.filter((entry) => {
      entry.age += dt;
      entry.sprite.position.y += dt * 0.7;
      entry.sprite.material.opacity = Math.min(1, (1.8 - entry.age) * 2);
      if (entry.age < 1.8) return true;
      this.remove(entry);
      return false;
    });
  }

  private remove(entry: Entry) {
    this.root.remove(entry.sprite);
    entry.sprite.material.map?.dispose();
    entry.sprite.material.dispose();
  }

  dispose() {
    this.entries.forEach((entry) => this.remove(entry));
    this.entries = [];
  }
}
