/** Slanted volumetric light shafts from the moon (Ultra only). */
import * as THREE from 'three';
import { heightAt } from '../../game/arena/heightfield';
import { createRandom } from '../../game/core/random';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying float vFacing;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 normalW = normalize(mat3(modelMatrix) * normal);
    vFacing = abs(dot(normalW, normalize(cameraPosition - world.xyz)));
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vUv;
  varying float vFacing;
  void main() {
    float across = pow(1.0 - abs(vUv.x - 0.5) * 2.0, 2.0);
    float along = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
    float streak = 0.65 + 0.35 * sin(vUv.x * 17.0 + uTime * 0.23 + uPhase) * sin(vUv.x * 7.0 - uTime * 0.17 + uPhase * 2.0);
    float breathe = 0.7 + 0.3 * sin(uTime * 0.31 + uPhase);
    float a = across * along * streak * breathe * smoothstep(0.05, 0.6, vFacing) * uStrength;
    gl_FragColor = vec4(uColor * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createGodRays(ctx: BuildContext, lightDirection: THREE.Vector3): SceneElement {
  const root = new THREE.Group();
  const random = createRandom(4711);
  const materials: THREE.ShaderMaterial[] = [];
  const axis = lightDirection.clone().normalize();
  const spots: [number, number][] = [
    [-27, 4],
    [-20, -8],
    [-6, -23],
    [19, 12],
    [3, 3],
    [26, -18],
    [-12, 30],
    [33, 26],
    [-34, -22],
  ];
  for (const [index, [x, z]] of spots.entries()) {
    const length = random.range(22, 30);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: ctx.shared.time,
        uPhase: { value: index * 1.9 },
        uColor: { value: new THREE.Color(index % 4 === 3 ? '#ffe2b0' : '#9fb4ff') },
        uStrength: { value: index === 4 ? 0.07 : random.range(0.1, 0.16) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    materials.push(material);
    const geometry = new THREE.PlaneGeometry(random.range(2.2, 4.5), length).translate(0, length / 2, 0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, heightAt(x, z) - 0.4, z);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    mesh.renderOrder = 2;
    root.add(mesh);
  }
  const applyQuality = (profile: QualityProfile) => {
    root.visible = profile.godRays;
  };
  applyQuality(ctx.profile);
  const toEye = new THREE.Vector3();
  const side = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  return {
    root,
    applyQuality,
    update(_dt, _time, camera) {
      if (!root.visible) return;
      // Rotate each shaft around its axis to face the camera.
      for (const mesh of root.children) {
        toEye.copy(camera.position).sub(mesh.position);
        side.crossVectors(axis, toEye).normalize();
        normal.crossVectors(side, axis).normalize();
        basis.makeBasis(side, axis, normal);
        mesh.quaternion.setFromRotationMatrix(basis);
      }
    },
  };
}
