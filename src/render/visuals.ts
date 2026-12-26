import * as THREE from 'three';
import type { HighlightUniform } from './materials';

/** The render-side handle of a selectable game entity. */
export interface EntityVisual {
  id: string;
  /** Ground position, used for the selection wreath and labels. */
  anchor: THREE.Vector3;
  pick: THREE.Mesh;
  highlight: HighlightUniform;
  radius: number;
  height: number;
}

const proxyMaterial = new THREE.MeshBasicMaterial();

export function createVisual(
  id: string,
  anchor: THREE.Vector3,
  radius: number,
  height: number,
  highlight: HighlightUniform,
  pickRadius = radius,
): EntityVisual {
  // Invisible proxy: raycasting ignores visibility, rendering does not.
  const pick = new THREE.Mesh(new THREE.CylinderGeometry(pickRadius, pickRadius, height, 10), proxyMaterial);
  pick.position.set(anchor.x, anchor.y + height / 2, anchor.z);
  pick.visible = false;
  pick.userData.entityId = id;
  pick.updateMatrixWorld();
  return { id, anchor, pick, highlight, radius, height };
}
