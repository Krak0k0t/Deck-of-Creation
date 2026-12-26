import { DIFFICULTIES, type DifficultyId } from '../game/difficulty';
import { isLanguage, type LanguageId } from '../i18n/languages';
import { DEFAULT_BINDINGS, sanitizeBindings, type Bindings } from './bindings';
import { QUALITY_LEVELS, type QualityLevel } from './quality';
import { readJson, type KeyValueStorage } from './storage';

export const SETTINGS_KEY = 'deckOfCreation.settings.v1';

export interface Settings {
  language: LanguageId;
  graphics: QualityLevel;
  difficulty: DifficultyId;
  musicVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  musicPlaying: boolean;
  bindings: Bindings;
}

export const defaultSettings = (graphics: QualityLevel): Settings => ({
  language: 'en',
  graphics,
  difficulty: 'classic',
  musicVolume: 0.6,
  ambientVolume: 0.55,
  sfxVolume: 0.7,
  musicPlaying: true,
  bindings: structuredClone(DEFAULT_BINDINGS),
});

const volume = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;

export function loadSettings(storage: KeyValueStorage, graphics: QualityLevel): Settings {
  const defaults = defaultSettings(graphics);
  const data = readJson(storage, SETTINGS_KEY) as Partial<Settings> | null;
  if (!data) return defaults;
  return {
    language: isLanguage(data.language) ? data.language : defaults.language,
    graphics: QUALITY_LEVELS.includes(data.graphics!) ? data.graphics! : defaults.graphics,
    difficulty: DIFFICULTIES.some((d) => d.id === data.difficulty) ? data.difficulty! : defaults.difficulty,
    musicVolume: volume(data.musicVolume, defaults.musicVolume),
    ambientVolume: volume(data.ambientVolume, defaults.ambientVolume),
    sfxVolume: volume(data.sfxVolume, defaults.sfxVolume),
    musicPlaying: typeof data.musicPlaying === 'boolean' ? data.musicPlaying : defaults.musicPlaying,
    bindings: sanitizeBindings(data.bindings),
  };
}

export const saveSettings = (storage: KeyValueStorage, settings: Settings) =>
  storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
