import * as THREE from 'three';
import { heightAt, streamInfo, streamWaterLevel } from '../../game/arena/heightfield';
import { POND, STREAM_HALF_WIDTH, STREAM_PATH, WORLD_HALF_SIZE } from '../../game/arena/layout';
import type { QualityProfile } from '../../settings/quality';
import type { BuildContext, SceneElement } from '../context';
import type { ShaderPatch, SharedUniforms } from '../materials';

/** Bioluminescent foam where the water gets shallow. */
const shorePatch = (shared: SharedUniforms): ShaderPatch => ({
  key: 'shore',
  uniforms: { uTime: shared.time },
  vertexPars: 'attribute float waterDepth; varying float vWaterDepth;',
  vertex: 'vWaterDepth = waterDepth;',
  fragmentPars: 'uniform float uTime; varying float vWaterDepth;',
  color: `{
    float shore = 1.0 - smoothstep(0.0, 0.2, vWaterDepth);
    float ripple = sin(uTime * 1.6 + vFowWorld.x * 2.3 + vFowWorld.z * 1.9) * 0.5 + 0.5;
    gl_FragColor.rgb += vec3(0.08, 0.55, 0.55) * shore * (0.25 + ripple * 0.35);
    gl_FragColor.a *= smoothstep(-0.05, 0.08, vWaterDepth);
  }`,
});

function surface(points: THREE.Vector3[][], uvs: THREE.Vector2[][]) {
  const columns = points[0]!.length;
  const positions: number[] = [];
  const uv: number[] = [];
  const depth: number[] = [];
  const indices: number[] = [];
  points.forEach((row, r) => {
    row.forEach((p, c) => {
      positions.push(p.x, p.y, p.z);
      uv.push(uvs[r]![c]!.x, uvs[r]![c]!.y);
      depth.push(p.y - heightAt(p.x, p.z));
      if (r && c) {
        const a = (r - 1) * columns + c - 1;
        indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
      }
    });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('waterDepth', new THREE.Float32BufferAttribute(depth, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Winding differs between ribbon and disc; make every normal point up.
  if ((geometry.attributes.normal as THREE.BufferAttribute).getY(0) < 0) {
    indices.reverse();
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
  }
  return geometry;
}

function streamGeometry() {
  const half = STREAM_HALF_WIDTH + 1.5;
  const centers: THREE.Vector2[] = [];
  for (let i = 0; i < STREAM_PATH.length - 1; i++) {
    const a = STREAM_PATH[i]!;
    const b = STREAM_PATH[i + 1]!;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.2);
    for (let s = 0; s < steps; s++) {
      const x = a.x + ((b.x - a.x) * s) / steps;
      const z = a.z + ((b.z - a.z) * s) / steps;
      if (Math.abs(x) < WORLD_HALF_SIZE && Math.abs(z) < WORLD_HALF_SIZE) centers.push(new THREE.Vector2(x, z));
    }
  }
  const points: THREE.Vector3[][] = [];
  const uvs: THREE.Vector2[][] = [];
  let length = 0;
  centers.forEach((center, i) => {
    const direction = centers[Math.min(centers.length - 1, i + 2)]!.clone().sub(centers[Math.max(0, i - 2)]!).normalize();
    const side = new THREE.Vector2(-direction.y, direction.x);
    if (i) length += center.distanceTo(centers[i - 1]!);
    const row: THREE.Vector3[] = [];
    const uvRow: THREE.Vector2[] = [];
    for (let c = 0; c <= 10; c++) {
      const offset = (c / 10) * 2 - 1;
      const x = center.x + side.x * offset * half;
      const z = center.y + side.y * offset * half;
      row.push(new THREE.Vector3(x, streamWaterLevel(streamInfo(x, z).progress), z));
      uvRow.push(new THREE.Vector2(c / 10, length / 4));
    }
    points.push(row);
    uvs.push(uvRow);
  });
  return surface(points, uvs);
}

function pondGeometry() {
  const points: THREE.Vector3[][] = [];
  const uvs: THREE.Vector2[][] = [];
  for (let r = 0; r <= 10; r++) {
    const radius = (r / 10) * POND.radius;
    const row: THREE.Vector3[] = [];
    const uvRow: THREE.Vector2[] = [];
    for (let s = 0; s <= 40; s++) {
      const a = (s / 40) * Math.PI * 2;
      const x = POND.x + Math.sin(a) * radius;
      const z = POND.z + Math.cos(a) * radius;
      row.push(new THREE.Vector3(x, POND.waterLevel - 0.004, z));
      uvRow.push(new THREE.Vector2(x / 4, z / 4));
    }
    points.push(row);
    uvs.push(uvRow);
  }
  return surface(points, uvs);
}

export function createWater(ctx: BuildContext): SceneElement {
  const normals = ctx.textures.waterNormal.clone();
  normals.repeat.set(1.4, 1);
  const material = ctx.materials.physical(
    {
      color: '#154a58',
      roughness: 0.09,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      normalMap: normals,
      normalScale: new THREE.Vector2(0.35, 0.35),
      transparent: true,
      opacity: 0.84,
      ior: 1.33,
      thickness: 0.5,
      envMapIntensity: 1.6,
    },
    shorePatch(ctx.shared),
  );
  const root = new THREE.Group();
  for (const geometry of [streamGeometry(), pondGeometry()]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    root.add(mesh);
  }
  const applyQuality = (profile: QualityProfile) => {
    const transmission = profile.transmission ? 0.35 : 0;
    if (material.transmission !== transmission) {
      material.transmission = transmission;
      material.needsUpdate = true;
    }
  };
  applyQuality(ctx.profile);
  return {
    root,
    applyQuality,
    update(dt) {
      normals.offset.y -= dt * 0.09;
      normals.offset.x = Math.sin(performance.now() * 0.0002) * 0.05;
    },
  };
}
