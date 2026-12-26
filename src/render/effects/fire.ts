/** Procedural flame billboards with noise flicker shared by their light. */
import * as THREE from 'three';
import { valueNoise } from '../../game/core/random';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Billboard around the vertical axis so flames always face the camera.
    vec3 origin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 toEye = cameraPosition - origin;
    vec3 right = normalize(vec3(toEye.z, 0.0, -toEye.x));
    float scale = length(modelMatrix[0].xyz);
    vec3 world = origin + right * position.x * scale + vec3(0.0, position.y * scale, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vUv - vec2(0.5, 0.0);
    float n = noise(vec2(vUv.x * 4.0 + uSeed, vUv.y * 3.0 - uTime * 2.6)) * 0.65
            + noise(vec2(vUv.x * 9.0, vUv.y * 7.0 - uTime * 4.1 + uSeed)) * 0.35;
    p.x += (n - 0.5) * 0.28 * vUv.y;
    float body = 1.0 - smoothstep(0.0, 0.42 * (1.0 - vUv.y * 0.8), abs(p.x));
    float flame = body * smoothstep(1.0, 0.35, vUv.y + (n - 0.5) * 0.55) * smoothstep(0.0, 0.08, vUv.y);
    vec3 color = mix(uColor, vec3(1.0, 0.93, 0.7), smoothstep(0.45, 0.95, flame));
    gl_FragColor = vec4(color * flame * uIntensity, flame);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createFlame(time: THREE.IUniform<number>, color: string, width: number, height: number, seed: number) {
  const geometry = new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: time,
      uSeed: { value: seed },
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: 2.2 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3;
  return mesh;
}

/** Smooth 0..1 flicker signal, different for every seed. */
export const flicker = (time: number, seed: number) =>
  valueNoise(time * 7.3, seed * 3.1, 5) * 0.65 + valueNoise(time * 19.7, seed, 7) * 0.35;

export interface FlickerLight {
  light: THREE.PointLight;
  base: number;
  seed: number;
  home: THREE.Vector3;
}

export function createFlickerLight(color: string, intensity: number, distance: number, position: THREE.Vector3, seed: number): FlickerLight {
  const light = new THREE.PointLight(color, intensity, distance, 1.6);
  light.position.copy(position);
  return { light, base: intensity, seed, home: position.clone() };
}

export function updateFlicker(lights: FlickerLight[], time: number) {
  for (const item of lights) {
    const f = flicker(time, item.seed);
    item.light.intensity = item.base * (0.72 + f * 0.56);
    item.light.position.set(
      item.home.x + (flicker(time, item.seed + 9) - 0.5) * 0.09,
      item.home.y + (f - 0.5) * 0.08,
      item.home.z + (flicker(time, item.seed + 17) - 0.5) * 0.09,
    );
  }
}
