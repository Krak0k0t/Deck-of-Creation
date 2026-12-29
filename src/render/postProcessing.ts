/**
 * High: bloom + ACES. Ultra: adds split-tone grading, saturation, contrast
 * and vignette. Lower presets render directly and allocate nothing here.
 */
import {
  BlendFunction,
  BloomEffect,
  BrightnessContrastEffect,
  Effect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import * as THREE from 'three';
import type { QualityProfile } from '../settings/quality';

const splitToneShader = /* glsl */ `
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    float light = dot(inputColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 shadows = vec3(0.93, 0.99, 0.98);
    vec3 highlights = vec3(1.08, 1.02, 0.91);
    outputColor = vec4(inputColor.rgb * mix(shadows, highlights, smoothstep(0.04, 0.6, light)), inputColor.a);
  }
`;

class SplitToneEffect extends Effect {
  constructor() {
    super('SplitTone', splitToneShader, { blendFunction: BlendFunction.NORMAL });
  }
}

export interface PostProcessing {
  render(dt: number): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  profile: QualityProfile,
): PostProcessing | null {
  if (!profile.bloom && !profile.grading) return null;
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: profile.msaa });
  composer.addPass(new RenderPass(scene, camera));
  const effects: Effect[] = [];
  if (profile.bloom) {
    // Only HDR emissive surfaces pass the threshold: selective by brightness.
    effects.push(new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.92, luminanceSmoothing: 0.15, intensity: 0.95, radius: 0.72 }));
  }
  effects.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
  if (profile.grading) {
    effects.push(
      new SplitToneEffect(),
      new HueSaturationEffect({ saturation: 0.1 }),
      new BrightnessContrastEffect({ contrast: 0.07, brightness: 0.01 }),
      new VignetteEffect({ offset: 0.28, darkness: 0.62 }),
    );
  }
  composer.addPass(new EffectPass(camera, ...effects));
  return {
    render: (dt) => composer.render(dt),
    setSize: (width, height) => composer.setSize(width, height, false),
    dispose: () => composer.dispose(),
  };
}
