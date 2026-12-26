/** Soft elliptical contact shadows that ground characters and props. */
import * as THREE from 'three';
import { heightAt, normalAt } from '../../game/arena/heightfield';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';

export interface ShadowCaster {
  x: number;
  z: number;
  width: number;
  depth: number;
  rotation: number;
  /** 1 on the ground, shrinking while airborne. */
  strength: number;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying float vStrength;
  attribute float strength;
  void main() {
    vUv = uv;
    vStrength = strength;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying float vStrength;
  void main() {
    gl_FragColor = vec4(0.02, 0.01, 0.06, texture2D(uMap, vUv).a * vStrength * 0.75);
  }
`;

export function createContactShadows(ctx: BuildContext, staticCasters: ShadowCaster[], dynamic: ShadowCaster[]): SceneElement {
  const all = [...staticCasters, ...dynamic];
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const strength = new THREE.InstancedBufferAttribute(new Float32Array(all.length), 1);
  geometry.setAttribute('strength', strength);
  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: ctx.textures.shadow } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, all.length);
  mesh.frustumCulled = false;
  mesh.renderOrder = 0;
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const spin = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const write = (caster: ShadowCaster, i: number) => {
    normal.set(...normalAt(caster.x, caster.z));
    tilt.setFromUnitVectors(up, normal);
    spin.setFromAxisAngle(up, caster.rotation);
    const scale = 0.75 + caster.strength * 0.25;
    matrix.compose(
      new THREE.Vector3(caster.x, heightAt(caster.x, caster.z) + 0.035, caster.z),
      tilt.multiply(spin),
      new THREE.Vector3(caster.width * scale, 1, caster.depth * scale),
    );
    mesh.setMatrixAt(i, matrix);
    strength.setX(i, caster.strength);
  };
  all.forEach(write);
  const applyQuality = (profile: QualityProfile) => {
    mesh.visible = profile.contactShadows;
  };
  applyQuality(ctx.profile);
  return {
    root: mesh,
    applyQuality,
    update() {
      if (!mesh.visible) return;
      dynamic.forEach((caster, i) => write(caster, staticCasters.length + i));
      mesh.instanceMatrix.needsUpdate = true;
      strength.needsUpdate = true;
    },
  };
}
