import * as THREE from 'three';
import { VISTA_DIRECTION } from '../../game/arena/layout';
import type { BuildContext, SceneElement } from '../context';

export const SKY_COLORS = {
  zenith: new THREE.Color('#0e1b1c'),
  middle: new THREE.Color('#1d3130'),
  horizon: new THREE.Color('#4a5e56'),
  fog: new THREE.Color('#283a34'),
};

/** Direction from the world toward the visible moon disc. */
export const MOON_DIRECTION = new THREE.Vector3(
  Math.sin(VISTA_DIRECTION - 0.3),
  Math.tan(0.13),
  Math.cos(VISTA_DIRECTION - 0.3),
).normalize();

const vertexShader = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    vec4 world = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * world;
    gl_Position.z = gl_Position.w * 0.99999;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMiddle;
  uniform vec3 uHorizon;
  uniform vec3 uMoon;
  uniform vec2 uVista;
  uniform float uTime;
  varying vec3 vDirection;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float h = max(dir.y, 0.0);
    vec3 color = mix(uHorizon, uMiddle, smoothstep(0.0, 0.16, h));
    color = mix(color, uZenith, smoothstep(0.16, 0.65, h));

    float toward = max(dot(normalize(dir.xz + 1e-5), uVista), 0.0);
    color += vec3(0.14, 0.12, 0.07) * pow(toward, 4.0) * (1.0 - smoothstep(0.0, 0.22, h));

    float cloud = noise(dir * vec3(4.0, 14.0, 4.0) + vec3(uTime * 0.01, 0.0, 0.0)) * noise(dir * 9.0);
    color += vec3(0.07, 0.09, 0.08) * smoothstep(0.22, 0.55, cloud) * (1.0 - smoothstep(0.05, 0.35, h));

    vec3 p = dir * 190.0;
    float star = hash(floor(p));
    if (star > 0.9935) {
      float d = length(fract(p) - 0.5);
      float twinkle = 0.7 + 0.3 * sin(uTime * 2.3 + star * 6000.0);
      color += vec3(0.92, 0.9, 0.8) * smoothstep(0.42, 0.0, d) * twinkle * smoothstep(0.02, 0.18, h) * 1.15;
    }

    float angle = acos(clamp(dot(dir, uMoon), -1.0, 1.0));
    float disc = smoothstep(0.034, 0.031, angle);
    float craters = noise(dir * 140.0) * 0.6 + noise(dir * 320.0) * 0.4;
    color = mix(color, vec3(1.0, 0.95, 0.84) * (1.25 + craters * 0.45), disc);
    color += vec3(0.32, 0.36, 0.3) * exp(-angle * 16.0) * 0.52 * (1.0 - disc);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSkyMaterial(time: THREE.IUniform<number>) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: SKY_COLORS.zenith },
      uMiddle: { value: SKY_COLORS.middle },
      uHorizon: { value: SKY_COLORS.horizon },
      uMoon: { value: MOON_DIRECTION },
      uVista: { value: new THREE.Vector2(Math.sin(VISTA_DIRECTION), Math.cos(VISTA_DIRECTION)) },
      uTime: time,
    },
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

export function createSky(ctx: BuildContext): SceneElement {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 24), createSkyMaterial(ctx.shared.time));
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return {
    root: mesh,
    update(_dt, _time, camera) {
      mesh.position.copy(camera.position);
    },
  };
}
