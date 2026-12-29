/**
 * PBR material factories plus composable shader patches: fog of war, wind
 * sway, selection rim light and wet ground.
 */
import * as THREE from 'three';

export interface SharedUniforms {
  time: THREE.IUniform<number>;
  wind: THREE.IUniform<number>;
  fowMap: THREE.IUniform<THREE.Texture | null>;
  /** x: half extent, y: 1 / size, z: enabled, w: unexplored brightness. */
  fow: THREE.IUniform<THREE.Vector4>;
  /** The point foliage must not hide (the hero). */
  focus: THREE.IUniform<THREE.Vector3>;
}

export const createSharedUniforms = (): SharedUniforms => ({
  time: { value: 0 },
  wind: { value: 1 },
  fowMap: { value: null },
  fow: { value: new THREE.Vector4(48, 1 / 96, 1, 0.42) },
  focus: { value: new THREE.Vector3() },
});

export interface ShaderPatch {
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  vertexPars?: string;
  vertex?: string;
  fragmentPars?: string;
  normal?: string;
  emissive?: string;
  roughness?: string;
  color?: string;
}

/** Keeps double-sided foliage lit from above on both faces. */
export const uniformNormalPatch: ShaderPatch = {
  key: 'uniformNormal',
  normal: 'normal = normalize(vNormal);',
};

/** Only bright vertex colours (petals, caps) glow. */
export const vertexGlowPatch: ShaderPatch = {
  key: 'vertexGlow',
  emissive: 'totalEmissiveRadiance *= smoothstep(0.45, 0.85, vColor.b);',
};

const patchesOf = new WeakMap<THREE.Material, ShaderPatch[]>();

export function addPatch<T extends THREE.Material>(material: T, patch: ShaderPatch): T {
  let patches = patchesOf.get(material);
  if (!patches) {
    const list: ShaderPatch[] = [];
    patches = list;
    patchesOf.set(material, list);
    material.onBeforeCompile = (shader) => {
      for (const p of list) Object.assign(shader.uniforms, p.uniforms);
      const join = (pick: (p: ShaderPatch) => string | undefined) => list.map(pick).filter(Boolean).join('\n');
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${join((p) => p.vertexPars)}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${join((p) => p.vertex)}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${join((p) => p.fragmentPars)}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${join((p) => p.roughness)}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${join((p) => p.normal)}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${join((p) => p.emissive)}`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${join((p) => p.color)}`);
    };
    material.customProgramCacheKey = () => list.map((p) => p.key).join('|');
  }
  patches.push(patch);
  material.needsUpdate = true;
  return material;
}

export function fogOfWarPatch(shared: SharedUniforms): ShaderPatch {
  return {
    key: 'fow',
    uniforms: { uFowMap: shared.fowMap, uFow: shared.fow },
    vertexPars: 'varying vec3 vFowWorld;',
    vertex: `{
      vec4 fowPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        fowPosition = instanceMatrix * fowPosition;
      #endif
      vFowWorld = (modelMatrix * fowPosition).xyz;
    }`,
    fragmentPars: 'uniform sampler2D uFowMap; uniform vec4 uFow; varying vec3 vFowWorld;',
    color: `{
      vec2 fowUv = (vFowWorld.xz + uFow.x) / (uFow.x * 2.0);
      float seen = 1.0;
      if (uFow.z > 0.5) seen = texture2D(uFowMap, fowUv).r;
      float outside = smoothstep(uFow.x - 9.0, uFow.x, length(vFowWorld.xz));
      float light = mix(mix(uFow.w, 1.0, seen), 0.8, outside);
      vec3 lit = gl_FragColor.rgb * light;
      vec3 mist = mix(vec3(dot(lit, vec3(0.3, 0.59, 0.11))), lit, 0.55) * vec3(0.86, 0.98, 0.94);
      gl_FragColor.rgb = mix(mist, lit, max(seen, outside));
    }`,
  };
}

/**
 * Screen-door dissolve for foliage between the camera and the hero, so trees
 * never hide the character. Requires the fog-of-war patch for world position.
 */
export function occlusionPatch(shared: SharedUniforms): ShaderPatch {
  return {
    key: 'occlusion',
    uniforms: { uFocus: shared.focus },
    fragmentPars: 'uniform vec3 uFocus;',
    color: `{
      vec3 ray = uFocus - cameraPosition;
      float t = clamp(dot(vFowWorld - cameraPosition, ray) / dot(ray, ray), 0.0, 1.0);
      float gap = length(vFowWorld - cameraPosition - ray * t);
      float hide = smoothstep(3.2, 1.6, gap) * step(t, 0.9);
      float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (hide * 0.85 > dither) discard;
    }`,
  };
}

/** Sways vertices by height; `scale` is the offset in metres at y = 1. */
export function windPatch(shared: SharedUniforms, scale: number, anchored = true): ShaderPatch {
  return {
    key: `wind${scale}${anchored}`,
    uniforms: { uTime: shared.time, uWind: shared.wind },
    vertexPars: 'uniform float uTime; uniform float uWind;',
    vertex: `{
      vec4 windOrigin = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        windOrigin = instanceMatrix * windOrigin;
      #endif
      windOrigin = modelMatrix * windOrigin;
      float phase = uTime * 1.7 + windOrigin.x * 0.31 + windOrigin.z * 0.27 + position.x * 0.6;
      float gust = sin(phase) * 0.65 + sin(phase * 2.3 + 1.3) * 0.35;
      float bend = ${anchored ? 'max(position.y, 0.0) * max(position.y, 0.0)' : '1.0'};
      transformed.x += gust * bend * uWind * ${scale.toFixed(4)};
      transformed.z += cos(phase * 0.8) * bend * uWind * ${(scale * 0.6).toFixed(4)};
    }`,
  };
}

export type HighlightUniform = THREE.IUniform<THREE.Vector4>;
export const createHighlight = (): HighlightUniform => ({ value: new THREE.Vector4(1, 0.85, 0.5, 0) });

export function highlightPatch(highlight: HighlightUniform): ShaderPatch {
  return {
    key: 'highlight',
    uniforms: { uHighlight: highlight },
    fragmentPars: 'uniform vec4 uHighlight;',
    color: `{
      float rim = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.0);
      gl_FragColor.rgb += uHighlight.rgb * uHighlight.a * (0.06 + rim * 0.9);
    }`,
  };
}

/** Lowers roughness where the `wetness` vertex attribute is set (shorelines). */
export const wetPatch: ShaderPatch = {
  key: 'wet',
  vertexPars: 'attribute float wetness; varying float vWetness;',
  vertex: 'vWetness = wetness;',
  fragmentPars: 'varying float vWetness;',
  roughness: 'roughnessFactor = mix(roughnessFactor, 0.18, vWetness);',
};

export class MaterialFactory {
  constructor(readonly shared: SharedUniforms) {}

  /** MeshStandardMaterial that is darkened by the fog of war. */
  standard(parameters: THREE.MeshStandardMaterialParameters, ...patches: ShaderPatch[]) {
    const material = new THREE.MeshStandardMaterial(parameters);
    for (const patch of patches) addPatch(material, patch);
    return addPatch(material, fogOfWarPatch(this.shared));
  }

  physical(parameters: THREE.MeshPhysicalMaterialParameters, ...patches: ShaderPatch[]) {
    const material = new THREE.MeshPhysicalMaterial(parameters);
    for (const patch of patches) addPatch(material, patch);
    return addPatch(material, fogOfWarPatch(this.shared));
  }
}
