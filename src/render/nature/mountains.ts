import * as THREE from 'three';
import { VISTA_DIRECTION } from '../../game/arena/layout';
import { wrapAngle } from '../../game/core/math';
import { fbm } from '../../game/core/random';
import type { SceneElement } from '../context';
import { addPatch } from '../materials';
import { SKY_COLORS } from './sky';

interface Layer {
  radius: number;
  base: number;
  amplitude: number;
  color: string;
  haze: number;
  seed: number;
}

const LAYERS: Layer[] = [
  { radius: 170, base: 4, amplitude: 24, color: '#2b2946', haze: 0.28, seed: 201 },
  { radius: 235, base: 8, amplitude: 42, color: '#3a3760', haze: 0.45, seed: 202 },
  { radius: 320, base: 14, amplitude: 70, color: '#57548a', haze: 0.62, seed: 203 },
];

function ridge(layer: Layer, angle: number) {
  const n = fbm(Math.cos(angle) * 6 + 10, Math.sin(angle) * 6 + 10, layer.seed, 5);
  const sharp = 1 - Math.abs(fbm(Math.cos(angle) * 14, Math.sin(angle) * 14, layer.seed + 9, 4) - 0.5) * 2;
  let height = layer.base + layer.amplitude * Math.max(0, n * 1.5 - 0.35) + sharp * layer.amplitude * 0.16;
  // A lone great peak frames the vista on the far layer.
  if (layer.radius > 300) {
    const off = wrapAngle(angle - VISTA_DIRECTION - 0.22);
    height += 34 * Math.exp(-((off / 0.11) ** 2));
  }
  return height;
}

export function createMountains(): SceneElement {
  const root = new THREE.Group();
  const segments = 420;
  for (const layer of LAYERS) {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const tint = new THREE.Color(layer.color);
    for (let i = 0; i <= segments; i++) {
      const angle = ((i % segments) / segments) * Math.PI * 2;
      const height = ridge(layer, angle);
      const rows: [number, number, number][] = [
        [layer.radius - 22, -14, 0.55],
        [layer.radius - 8, height * (0.45 + 0.2 * fbm(i * 0.07, 2, layer.seed, 3)), 0.85],
        [layer.radius, height, 1.2],
      ];
      for (const [radius, y, shade] of rows) {
        positions.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
        const snow = y > layer.amplitude * 0.72 ? 0.5 : 0;
        const color = tint.clone().multiplyScalar(shade).lerp(new THREE.Color('#aeb4e6'), snow);
        colors.push(color.r, color.g, color.b);
      }
      if (i) {
        const a = (i - 1) * 3;
        const b = i * 3;
        for (let row = 0; row < 2; row++) {
          indices.push(a + row, b + row, a + row + 1, a + row + 1, b + row, b + row + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      fog: false,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    addPatch(material, {
      key: `haze${layer.haze}`,
      uniforms: { uHaze: { value: SKY_COLORS.horizon }, uHazeAmount: { value: layer.haze } },
      vertexPars: 'varying float vRidge;',
      vertex: 'vRidge = position.y;',
      fragmentPars: 'uniform vec3 uHaze; uniform float uHazeAmount; varying float vRidge;',
      color: 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, clamp(uHazeAmount + 0.45 * (1.0 - smoothstep(-4.0, 22.0, vRidge)), 0.0, 0.95));',
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
  }
  return { root };
}
