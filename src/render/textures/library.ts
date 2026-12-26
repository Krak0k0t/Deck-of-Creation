import type * as THREE from 'three';
import { clamp, smoothstep } from '../../game/core/math';
import { createRandom, fbm, valueNoise } from '../../game/core/random';
import { canvasTexture, gray, normalTexture, pixelTexture, type Rgba } from './canvas';

export interface TextureLibrary {
  ground: THREE.Texture;
  groundNormal: THREE.Texture;
  rock: THREE.Texture;
  rockNormal: THREE.Texture;
  bark: THREE.Texture;
  barkNormal: THREE.Texture;
  leaves: THREE.Texture;
  fern: THREE.Texture;
  cloth: THREE.Texture;
  clothNormal: THREE.Texture;
  leather: THREE.Texture;
  rustColor: THREE.Texture;
  rustMetal: THREE.Texture;
  feather: THREE.Texture;
  hair: THREE.Texture;
  waterNormal: THREE.Texture;
  dot: THREE.Texture;
  leafSprite: THREE.Texture;
  shadow: THREE.Texture;
  rune: THREE.Texture;
  leafVeins: THREE.Texture;
}

const rockHeight = (u: number, v: number) => {
  const base = fbm(u * 8, v * 8, 11, 5, 8);
  const crack = Math.abs(fbm(u * 6, v * 6, 23, 3, 6) - 0.5);
  return base - (1 - smoothstep(0, 0.035, crack)) * 0.35;
};

const barkHeight = (u: number, v: number) => {
  const warp = valueNoise(u * 4, v * 4, 31, 4) * 1.2;
  const ridge = Math.abs(valueNoise(u * 18 + warp, v * 3, 37, 18) - 0.5) * 2;
  return ridge * 0.8 + fbm(u * 24, v * 24, 41, 3, 24) * 0.25;
};

const leafShape = (g: CanvasRenderingContext2D, length: number, width: number) => {
  g.beginPath();
  g.moveTo(0, -length / 2);
  g.bezierCurveTo(width, -length / 4, width * 0.8, length / 4, 0, length / 2);
  g.bezierCurveTo(-width * 0.8, length / 4, -width, -length / 4, 0, -length / 2);
  g.closePath();
};

export function createTextureLibrary(size: number): TextureLibrary {
  const half = Math.min(size, 512) / 2;

  const ground = pixelTexture(
    size,
    (u, v) => {
      const blotch = fbm(u * 6, v * 6, 3, 5, 6);
      const fine = fbm(u * 40, v * 40, 5, 3, 40);
      const pebble = smoothstep(0.72, 0.8, valueNoise(u * 64, v * 64, 9, 64));
      const value = clamp(150 + (blotch - 0.5) * 90 + (fine - 0.5) * 70 + pebble * 45, 60, 255);
      return [value, value, value * 0.97, 255];
    },
    { srgb: false, repeat: true },
  );
  const groundNormal = normalTexture(
    half,
    (u, v) => fbm(u * 24, v * 24, 5, 4, 24) + smoothstep(0.72, 0.8, valueNoise(u * 64, v * 64, 9, 64)) * 0.4,
    2.2,
  );

  const rock = pixelTexture(
    half,
    (u, v) => {
      const h = rockHeight(u, v);
      const speck = valueNoise(u * 90, v * 90, 13, 90);
      return gray(clamp(175 + (h - 0.5) * 220 + (speck - 0.5) * 40, 40, 255));
    },
    { repeat: true },
  );
  const rockNormal = normalTexture(half, rockHeight, 6);

  const bark = pixelTexture(
    half,
    (u, v) => {
      const h = barkHeight(u, v);
      const value = clamp(95 + h * 150, 30, 255);
      return [value, value * 0.93, value * 0.86, 255];
    },
    { repeat: true },
  );
  const barkNormal = normalTexture(half, barkHeight, 3.5);

  const leaves = canvasTexture(half, half, (g) => {
    const random = createRandom(71);
    const c = half / 2;
    for (let i = 0; i < 95; i++) {
      const angle = random.range(0, Math.PI * 2);
      const r = Math.sqrt(random.next()) * half * 0.4;
      g.save();
      g.translate(c + Math.cos(angle) * r, c + Math.sin(angle) * r);
      g.rotate(angle + Math.PI / 2 + random.range(-0.7, 0.7));
      const length = half * random.range(0.13, 0.2);
      const light = 55 + random.range(-10, 25) + (i / 95) * 20;
      g.fillStyle = `hsl(${random.range(88, 132)}, 38%, ${light}%)`;
      leafShape(g, length, length * 0.36);
      g.fill();
      g.strokeStyle = `hsla(100, 30%, ${light + 18}%, 0.7)`;
      g.lineWidth = half / 256;
      g.beginPath();
      g.moveTo(0, -length * 0.42);
      g.lineTo(0, length * 0.42);
      g.stroke();
      g.restore();
    }
  });

  const fern = canvasTexture(half / 2, half, (g) => {
    const w = half / 2;
    g.strokeStyle = '#8fbf8a';
    g.lineWidth = w * 0.03;
    g.beginPath();
    g.moveTo(w / 2, half);
    g.quadraticCurveTo(w * 0.52, half * 0.5, w / 2, half * 0.03);
    g.stroke();
    for (let i = 0; i < 18; i++) {
      const t = i / 18;
      const y = half * (0.94 - t * 0.9);
      const length = w * 0.46 * (1 - t * 0.8);
      for (const side of [-1, 1]) {
        g.save();
        g.translate(w / 2, y);
        g.rotate(side * (1.1 - t * 0.3));
        g.translate(0, -length / 2);
        g.fillStyle = `hsl(${110 + t * 20}, 36%, ${42 + t * 22}%)`;
        leafShape(g, length, length * 0.17);
        g.fill();
        g.restore();
      }
    }
  });

  const clothHeight = (u: number, v: number) =>
    Math.sin(u * Math.PI * 2 * 48) * Math.sin(v * Math.PI * 2 * 48) * 0.18 + fbm(u * 10, v * 10, 51, 4, 10);
  const cloth = pixelTexture(
    256,
    (u, v) => gray(clamp(185 + (clothHeight(u, v) - 0.5) * 120, 90, 255)),
    { repeat: true },
  );
  const clothNormal = normalTexture(256, clothHeight, 2);

  const leather = pixelTexture(
    256,
    (u, v) => {
      const blotch = fbm(u * 7, v * 7, 61, 4, 7);
      const pore = smoothstep(0.7, 0.85, valueNoise(u * 80, v * 80, 63, 80));
      return gray(clamp(190 + (blotch - 0.5) * 160 - pore * 50, 60, 255));
    },
    { repeat: true },
  );

  const rustAmount = (u: number, v: number) => smoothstep(0.52, 0.66, fbm(u * 7, v * 7, 81, 5, 7));
  const rustColor = pixelTexture(
    256,
    (u, v): Rgba => {
      const rust = rustAmount(u, v);
      const grain = (fbm(u * 40, v * 40, 83, 2, 40) - 0.5) * 50;
      return [125 + rust * 30 + grain, 128 - rust * 38 + grain, 138 - rust * 78 + grain, 255];
    },
    { repeat: true },
  );
  // Green channel: roughness, blue channel: metalness (three.js convention).
  const rustMetal = pixelTexture(
    256,
    (u, v): Rgba => {
      const rust = rustAmount(u, v);
      return [0, 90 + rust * 150, 255 - rust * 190, 255];
    },
    { srgb: false, repeat: true },
  );

  const feather = canvasTexture(64, 256, (g) => {
    const gradient = g.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#d6cdb6');
    gradient.addColorStop(0.55, '#a89a7a');
    gradient.addColorStop(1, '#5e5040');
    g.fillStyle = gradient;
    g.beginPath();
    g.moveTo(32, 4);
    g.bezierCurveTo(62, 40, 60, 190, 32, 252);
    g.bezierCurveTo(4, 190, 2, 40, 32, 4);
    g.fill();
    g.strokeStyle = 'rgba(70,55,40,0.55)';
    for (let y = 30; y < 240; y += 26) {
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(32, y);
      g.lineTo(58, y + 20);
      g.moveTo(32, y);
      g.lineTo(6, y + 20);
      g.stroke();
    }
    g.globalCompositeOperation = 'destination-out';
    g.lineWidth = 1.5;
    for (let y = 60; y < 240; y += 37) {
      g.beginPath();
      g.moveTo(34, y);
      g.lineTo(64, y + 14);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = '#efe6cf';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(32, 6);
    g.lineTo(32, 250);
    g.stroke();
  });

  const hair = canvasTexture(128, 256, (g) => {
    const random = createRandom(91);
    for (let i = 0; i < 150; i++) {
      const x = 64 + (random.next() - 0.5) * 108;
      const length = 130 + random.next() * 124 - Math.abs(x - 64) * 0.9;
      const light = 62 + random.range(-16, 26);
      g.strokeStyle = `hsl(36, 14%, ${light}%)`;
      g.lineWidth = random.range(1.2, 2.6);
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + random.range(-10, 10), length * 0.35, x + random.range(-14, 14), length * 0.7, x + random.range(-18, 18), length);
      g.stroke();
    }
  });

  const waterNormal = normalTexture(256, (u, v) => fbm(u * 6, v * 6, 101, 4, 6), 3);

  const dot = canvasTexture(64, 64, (g) => {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  });

  const leafSprite = canvasTexture(64, 64, (g) => {
    g.translate(32, 32);
    g.rotate(0.7);
    g.fillStyle = '#ffffff';
    leafShape(g, 56, 18);
    g.fill();
  });

  const shadow = canvasTexture(
    128,
    128,
    (g) => {
      const gradient = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(0,0,0,0.85)');
      gradient.addColorStop(0.5, 'rgba(0,0,0,0.45)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gradient;
      g.fillRect(0, 0, 128, 128);
    },
    { srgb: false },
  );

  const rune = canvasTexture(128, 256, (g) => {
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.shadowColor = '#ffffff';
    g.shadowBlur = 4;
    // Angular carved glyphs in the spirit of old runic alphabets.
    const glyphs = [
      'M50 22 L50 86 M50 30 L80 46 L50 62',
      'M46 102 L78 126 L46 150 M82 102 L50 126 L82 150',
      'M64 168 L64 236 M64 182 L44 164 M64 182 L84 164 M64 212 L82 232',
    ];
    for (const path of glyphs) g.stroke(new Path2D(path));
  });

  const leafVeins = canvasTexture(256, 256, (g) => {
    const gradient = g.createLinearGradient(0, 256, 0, 0);
    gradient.addColorStop(0, '#2c5a40');
    gradient.addColorStop(1, '#5c9a62');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(190,240,170,0.6)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(128, 256);
    g.lineTo(128, 6);
    g.stroke();
    g.lineWidth = 2.4;
    for (let y = 230; y > 30; y -= 28) {
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(128, y);
        g.quadraticCurveTo(128 + side * 60, y - 14, 128 + side * 112, y - 52);
        g.stroke();
      }
    }
  });

  return {
    ground,
    groundNormal,
    rock,
    rockNormal,
    bark,
    barkNormal,
    leaves,
    fern,
    cloth,
    clothNormal,
    leather,
    rustColor,
    rustMetal,
    feather,
    hair,
    waterNormal,
    dot,
    leafSprite,
    shadow,
    rune,
    leafVeins,
  };
}

export function disposeTextureLibrary(library: TextureLibrary) {
  for (const texture of Object.values(library)) (texture as THREE.Texture).dispose();
}
