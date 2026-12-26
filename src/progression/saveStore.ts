import type { SessionSnapshot } from '../game/GameSession';
import { readJson, type KeyValueStorage } from '../settings/storage';
import { CHAPTERS, getChapter } from './chapters';

export const SAVE_KEY = 'deckOfCreation.save.v1';

export interface Checkpoint extends SessionSnapshot {
  chapterId: string;
}

export interface SaveData {
  version: 1;
  unlockedChapters: string[];
  completedChapters: string[];
  rewards: string[];
  checkpoint: Checkpoint | null;
}

export const emptySave = (): SaveData => ({
  version: 1,
  unlockedChapters: [CHAPTERS[0]!.id],
  completedChapters: [],
  rewards: [],
  checkpoint: null,
});

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

function parseCheckpoint(value: unknown): Checkpoint | null {
  const c = value as Partial<Checkpoint> | null;
  const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  if (!c || !getChapter(String(c.chapterId)) || !c.hero || !finite(c.hero.x) || !finite(c.hero.z)) return null;
  return {
    chapterId: c.chapterId!,
    hero: { x: c.hero.x, z: c.hero.z, facing: finite(c.hero.facing) ? c.hero.facing : 0 },
    round: finite(c.round) ? c.round! : 1,
    resources: typeof c.resources === 'object' && c.resources ? (c.resources as Record<string, number>) : {},
    explored: typeof c.explored === 'string' ? c.explored : '',
  };
}

export function parseSave(value: unknown): SaveData | null {
  const data = value as Partial<SaveData> | null;
  if (!data || data.version !== 1) return null;
  return {
    version: 1,
    unlockedChapters: union(emptySave().unlockedChapters, strings(data.unlockedChapters)),
    completedChapters: strings(data.completedChapters),
    rewards: strings(data.rewards),
    checkpoint: parseCheckpoint(data.checkpoint),
  };
}

export class SaveStore {
  constructor(private readonly storage: KeyValueStorage) {}

  load(): SaveData {
    return parseSave(readJson(this.storage, SAVE_KEY)) ?? emptySave();
  }

  hasSave() {
    return parseSave(readJson(this.storage, SAVE_KEY)) !== null;
  }

  private write(data: SaveData) {
    this.storage.setItem(SAVE_KEY, JSON.stringify(data));
    return data;
  }

  /** Full reset; only ever called from an explicit "New game". */
  newGame() {
    return this.write(emptySave());
  }

  /** Entering a chapter unlocks it; replaying never removes later progress. */
  enterChapter(id: string) {
    const data = this.load();
    data.unlockedChapters = union(data.unlockedChapters, [id]);
    return this.write(data);
  }

  completeChapter(id: string, rewards: string[] = []) {
    const data = this.load();
    const next = getChapter(id)?.next;
    data.completedChapters = union(data.completedChapters, [id]);
    data.unlockedChapters = union(data.unlockedChapters, next ? [id, next] : [id]);
    data.rewards = union(data.rewards, rewards);
    if (data.checkpoint?.chapterId === id) data.checkpoint = null;
    return this.write(data);
  }

  saveCheckpoint(checkpoint: Checkpoint) {
    const data = this.load();
    data.checkpoint = checkpoint;
    return this.write(data);
  }

  /** Abandoning an attempt drops its mid-chapter state, nothing else. */
  clearCheckpoint(chapterId: string) {
    const data = this.load();
    if (data.checkpoint?.chapterId === chapterId) data.checkpoint = null;
    return this.write(data);
  }
}
