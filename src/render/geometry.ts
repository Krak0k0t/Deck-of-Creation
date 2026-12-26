import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { valueNoise } from '../game/core/random';

/** Cheap 3D value noise in [-1, 1] from three 2D lookups. */
export function noise3(x: number, y: number, z: number, seed = 0) {
  return (
    ((valueNoise(x, y, seed) + valueNoise(y + 19.1, z, seed + 1) + valueNoise(z, x + 7.3, seed + 2)) / 3) * 2 - 1
  );
}

/** Pushes vertices along their direction from the origin by 3D noise. */
export function displaceRadial(geometry: THREE.BufferGeometry, amount: number, frequency: number, seed: number) {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const n =
      noise3(v.x * frequency, v.y * frequency, v.z * frequency, seed) +
      noise3(v.x * frequency * 2.7, v.y * frequency * 2.7, v.z * frequency * 2.7, seed + 5) * 0.4;
    const length = v.length() || 1;
    v.multiplyScalar(1 + (n * amount) / length);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function paintVertices(
  geometry: THREE.BufferGeometry,
  paint: (position: THREE.Vector3, normal: THREE.Vector3, color: THREE.Color) => void,
) {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    paint(p.fromBufferAttribute(position, i), n.fromBufferAttribute(normal, i), color);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Planar UVs chosen per face, good enough for noisy rock and stone textures. */
export function boxProjectUv(source: THREE.BufferGeometry, scale: number) {
  const geometry = source.index ? source.toNonIndexed() : source;
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(position.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    faceNormal.copy(b).sub(a).cross(c.clone().sub(a));
    const ax = Math.abs(faceNormal.x);
    const ay = Math.abs(faceNormal.y);
    const az = Math.abs(faceNormal.z);
    [a, b, c].forEach((vertex, j) => {
      const [u, v] = ax > ay && ax > az ? [vertex.z, vertex.y] : ay > az ? [vertex.x, vertex.z] : [vertex.x, vertex.y];
      uv[(i + j) * 2] = u * scale;
      uv[(i + j) * 2 + 1] = v * scale;
    });
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

export function merge(geometries: THREE.BufferGeometry[]) {
  const prepared = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = new Set(prepared.flatMap((g) => Object.keys(g.attributes)));
  for (const g of prepared) {
    const count = g.attributes.position!.count;
    if (names.has('uv') && !g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    if (names.has('color') && !g.attributes.color) {
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    }
  }
  return mergeGeometries(prepared)!;
}

/** A mesh placed with position/rotation/scale, for compact model building. */
export function part(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number] = [0, 0, 0],
  rotation: [number, number, number] = [0, 0, 0],
  scale: number | [number, number, number] = 1,
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  if (typeof scale === 'number') mesh.scale.setScalar(scale);
  else mesh.scale.set(...scale);
  return mesh;
}

/**
 * Merges the direct mesh children of every group that share a material, which
 * keeps rigged characters and props at a handful of draw calls.
 */
export function bakeStatic(root: THREE.Object3D) {
  for (const child of [...root.children]) {
    if (!(child as THREE.Mesh).isMesh) bakeStatic(child);
  }
  const groups = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of root.children) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || mesh.children.length || (mesh as THREE.InstancedMesh).isInstancedMesh || mesh.userData.keep) continue;
    const material = mesh.material as THREE.Material;
    if (!groups.has(material)) groups.set(material, []);
    groups.get(material)!.push(mesh);
  }
  for (const [material, meshes] of groups) {
    if (meshes.length < 2) continue;
    const baked = merge(
      meshes.map((mesh) => {
        mesh.updateMatrix();
        return mesh.geometry.clone().applyMatrix4(mesh.matrix);
      }),
    );
    const combined = new THREE.Mesh(baked, material);
    combined.castShadow = meshes.some((m) => m.castShadow);
    combined.receiveShadow = meshes.some((m) => m.receiveShadow);
    for (const mesh of meshes) {
      root.remove(mesh);
      mesh.geometry.dispose();
    }
    root.add(combined);
  }
}

export function setShadows(root: THREE.Object3D, cast: boolean, receive: boolean) {
  root.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) {
      object.castShadow = cast;
      object.receiveShadow = receive;
    }
  });
}

/** Tapered tube along a curve (trunks, roots, branches, antlers, staffs). */
export function taperedTube(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  segments = 12,
  radial = 8,
  bumps = 0,
  seed = 0,
) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(curve, segments, 1, radial, false);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, center);
    const radius = radiusStart + (radiusEnd - radiusStart) * t;
    for (let j = 0; j <= radial; j++) {
      const index = i * (radial + 1) + j;
      v.fromBufferAttribute(position, index).sub(center);
      // Wrap the noise angle so the seam (j = 0 and j = radial) matches.
      const angle = (j % radial) / radial;
      const bump = 1 + (valueNoise(angle * radial * 0.9, t * segments * 0.7, seed) - 0.5) * bumps;
      v.multiplyScalar(radius * bump).add(center);
      position.setXYZ(index, v.x, v.y, v.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}
