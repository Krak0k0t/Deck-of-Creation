/** Procedural textures painted on 2D canvases; no image downloads needed. */
import * as THREE from 'three';

export interface TextureOptions {
  srgb?: boolean;
  repeat?: boolean;
}

export type Rgba = [number, number, number, number];

function finish(canvas: HTMLCanvasElement, { srgb = true, repeat = false }: TextureOptions) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

export function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
  options: TextureOptions = {},
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  return finish(canvas, options);
}

/** Fills every pixel from `shade(u, v)` with u, v in [0, 1). */
export function pixelTexture(size: number, shade: (u: number, v: number) => Rgba, options: TextureOptions = {}) {
  return canvasTexture(
    size,
    size,
    (context) => {
      const image = context.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const [r, g, b, a] = shade(x / size, y / size);
          const i = (y * size + x) * 4;
          image.data[i] = r;
          image.data[i + 1] = g;
          image.data[i + 2] = b;
          image.data[i + 3] = a;
        }
      }
      context.putImageData(image, 0, 0);
    },
    options,
  );
}

/** Tangent-space normal map from a tileable height function. */
export function normalTexture(size: number, height: (u: number, v: number) => number, strength: number) {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) heights[y * size + x] = height(x / size, y / size);
  }
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)]!;
  return pixelTexture(
    size,
    (u, v) => {
      const x = Math.round(u * size);
      const y = Math.round(v * size);
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      return [(-dx / length) * 127 + 128, (dy / length) * 127 + 128, (1 / length) * 127 + 128, 255];
    },
    { srgb: false, repeat: true },
  );
}

export const gray = (value: number, alpha = 255): Rgba => [value, value, value, alpha];
