/**
 * Act I structure. Task 01 builds only chapter 1_1 (the arena); later
 * chapters are locked placeholders with no names, so nothing is spoiled.
 */
export interface ChapterDefinition {
  id: string;
  number: number;
  playable: boolean;
  next: string | null;
}

export const CHAPTERS: readonly ChapterDefinition[] = Array.from({ length: 7 }, (_, i) => ({
  id: `1_${i + 1}`,
  number: i + 1,
  playable: i === 0,
  next: i < 6 ? `1_${i + 2}` : null,
}));

/** Story rewards (testimonies, artefacts). None exist before the campaign. */
export interface RewardDefinition {
  id: string;
  nameKey: string;
  chapterId: string;
}

export const REWARDS: readonly RewardDefinition[] = [];

export const getChapter = (id: string) => CHAPTERS.find((chapter) => chapter.id === id);
