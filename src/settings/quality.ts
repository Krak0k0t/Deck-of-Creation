/** Four graphics presets. Every costly feature is gated by one of these flags. */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

export interface QualityProfile {
  level: QualityLevel;
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  contactShadows: boolean;
  bloom: boolean;
  /** Vignette, colour grading and ACES tone mapping in the composer. */
  grading: boolean;
  msaa: number;
  godRays: boolean;
  grassTufts: number;
  flora: number;
  treeCards: number;
  particles: number;
  fireflies: boolean;
  fallingLeaves: boolean;
  heroTrail: boolean;
  aimArc: boolean;
  torchLights: boolean;
  magicLights: boolean;
  transmission: boolean;
  screenShake: number;
  uiAnimations: boolean;
  uiBlur: boolean;
  cardTilt: boolean;
  textureSize: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  low: {
    level: 'low',
    pixelRatio: 0.85,
    shadows: false,
    shadowMapSize: 0,
    contactShadows: false,
    bloom: false,
    grading: false,
    msaa: 0,
    godRays: false,
    grassTufts: 0,
    flora: 0,
    treeCards: 0.3,
    particles: 0,
    fireflies: false,
    fallingLeaves: false,
    heroTrail: false,
    aimArc: false,
    torchLights: false,
    magicLights: false,
    transmission: false,
    screenShake: 0,
    uiAnimations: false,
    uiBlur: false,
    cardTilt: false,
    textureSize: 256,
  },
  medium: {
    level: 'medium',
    pixelRatio: 1.25,
    shadows: false,
    shadowMapSize: 0,
    contactShadows: false,
    bloom: false,
    grading: false,
    msaa: 0,
    godRays: false,
    grassTufts: 3500,
    flora: 0.3,
    treeCards: 0.55,
    particles: 0,
    fireflies: false,
    fallingLeaves: false,
    heroTrail: false,
    aimArc: false,
    torchLights: true,
    magicLights: false,
    transmission: false,
    screenShake: 0,
    uiAnimations: true,
    uiBlur: false,
    cardTilt: false,
    textureSize: 512,
  },
  high: {
    level: 'high',
    pixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    contactShadows: true,
    bloom: true,
    grading: false,
    msaa: 2,
    godRays: false,
    grassTufts: 13000,
    flora: 0.65,
    treeCards: 0.8,
    particles: 0.45,
    fireflies: true,
    fallingLeaves: false,
    heroTrail: false,
    aimArc: false,
    torchLights: true,
    magicLights: true,
    transmission: false,
    screenShake: 0.6,
    uiAnimations: true,
    uiBlur: true,
    cardTilt: false,
    textureSize: 512,
  },
  ultra: {
    level: 'ultra',
    pixelRatio: 2,
    shadows: true,
    shadowMapSize: 4096,
    contactShadows: true,
    bloom: true,
    grading: true,
    msaa: 4,
    godRays: true,
    grassTufts: 30000,
    flora: 1,
    treeCards: 1,
    particles: 1,
    fireflies: true,
    fallingLeaves: true,
    heroTrail: true,
    aimArc: true,
    torchLights: true,
    magicLights: true,
    transmission: true,
    screenShake: 1,
    uiAnimations: true,
    uiBlur: true,
    cardTilt: true,
    textureSize: 1024,
  },
};

/** Mobile GPUs get a lighter Ultra: smaller shadow map and pixel ratio. */
export function profileFor(level: QualityLevel, mobile: boolean): QualityProfile {
  const profile = QUALITY_PROFILES[level];
  if (!mobile) return profile;
  return {
    ...profile,
    pixelRatio: Math.min(profile.pixelRatio, 1.5),
    shadowMapSize: Math.min(profile.shadowMapSize, 2048),
    msaa: Math.min(profile.msaa, 2),
    grassTufts: Math.round(profile.grassTufts * 0.6),
    textureSize: Math.min(profile.textureSize, 512),
  };
}

export const defaultQuality = (mobile: boolean): QualityLevel => (mobile ? 'medium' : 'high');
