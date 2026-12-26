import { describe, expect, it } from 'vitest';
import { DICTIONARIES } from '../src/i18n';
import { en } from '../src/i18n/locales/en';
import { SaveStore } from '../src/progression/saveStore';
import { assignBinding, canBind, DEFAULT_BINDINGS, mouseActions, sanitizeBindings } from '../src/settings/bindings';
import { loadSettings, saveSettings } from '../src/settings/settings';
import type { KeyValueStorage } from '../src/settings/storage';

const memory = (): KeyValueStorage => {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
};

describe('saves', () => {
  it('starts without a save and unlocks only the first chapter', () => {
    const saves = new SaveStore(memory());
    expect(saves.hasSave()).toBe(false);
    expect(saves.load().unlockedChapters).toEqual(['1_1']);
  });

  it('keeps later progress when an earlier chapter is replayed', () => {
    const saves = new SaveStore(memory());
    saves.completeChapter('1_1', ['relic']);
    saves.enterChapter('1_1');
    const data = saves.load();
    expect(data.unlockedChapters).toContain('1_2');
    expect(data.completedChapters).toContain('1_1');
    expect(data.rewards).toContain('relic');
  });

  it('clears only the abandoned attempt', () => {
    const saves = new SaveStore(memory());
    saves.saveCheckpoint({ chapterId: '1_1', hero: { x: 1, z: 2, facing: 0 }, round: 3, resources: {}, explored: '' });
    saves.clearCheckpoint('1_2');
    expect(saves.load().checkpoint?.round).toBe(3);
    saves.clearCheckpoint('1_1');
    expect(saves.load().checkpoint).toBeNull();
  });

  it('ignores corrupted data', () => {
    const storage = memory();
    storage.setItem('deckOfCreation.save.v1', '{not json');
    expect(new SaveStore(storage).load().checkpoint).toBeNull();
  });
});

describe('settings and bindings', () => {
  it('round-trips settings and repairs invalid values', () => {
    const storage = memory();
    const settings = loadSettings(storage, 'high');
    saveSettings(storage, { ...settings, language: 'ru', graphics: 'ultra' });
    expect(loadSettings(storage, 'low')).toMatchObject({ language: 'ru', graphics: 'ultra' });
    storage.setItem('deckOfCreation.settings.v1', JSON.stringify({ language: 'xx', graphics: 'max', musicVolume: 7 }));
    expect(loadSettings(storage, 'low')).toMatchObject({ language: 'en', graphics: 'low', musicVolume: 1 });
  });

  it('moves a key away from a conflicting action', () => {
    const next = assignBinding(DEFAULT_BINDINGS, 'jump', 1, 'KeyW');
    expect(next.jump).toEqual(['Mouse2', 'KeyW']);
    expect(next.moveForward).toEqual([]);
  });

  it('lets drag and click actions share a mouse button', () => {
    const next = assignBinding(DEFAULT_BINDINGS, 'select', 0, 'Mouse0');
    expect(next.orbit).toContain('Mouse0');
    expect(mouseActions(next, 0, false)).toEqual(expect.arrayContaining(['select', 'orbit']));
    expect(mouseActions(next, 0, true)).toEqual(['pan']);
  });

  it('reserves Escape for pause', () => {
    expect(canBind('jump', 'Escape')).toBe(false);
    expect(sanitizeBindings({ jump: ['Escape', 'Space'] }).jump).toEqual(['Space']);
  });
});

describe('translations', () => {
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();

  it('covers every key with the same placeholders in all 16 languages', () => {
    expect(Object.keys(DICTIONARIES)).toHaveLength(16);
    for (const [language, dictionary] of Object.entries(DICTIONARIES)) {
      for (const key of Object.keys(en) as (keyof typeof en)[]) {
        expect(dictionary[key], `${language}.${key}`).toBeTruthy();
        expect(placeholders(dictionary[key]), `${language}.${key}`).toBe(placeholders(en[key]));
      }
    }
  });
});
