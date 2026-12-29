export type DifficultyId = 'story' | 'classic' | 'veteran' | 'nightmare';

export interface DifficultyPreset {
  id: DifficultyId;
  /** Multipliers applied to enemy stats when a chapter is loaded. */
  enemyHealth: number;
  enemyAttack: number;
  color: string;
}

export const DIFFICULTIES: readonly DifficultyPreset[] = [
  { id: 'story', enemyHealth: 0.7, enemyAttack: 0.7, color: '#749c94' },
  { id: 'classic', enemyHealth: 1, enemyAttack: 1, color: '#c5ac70' },
  { id: 'veteran', enemyHealth: 1.3, enemyAttack: 1.25, color: '#b87c4b' },
  { id: 'nightmare', enemyHealth: 1.7, enemyAttack: 1.55, color: '#a35648' },
];

export const getDifficulty = (id: DifficultyId) =>
  DIFFICULTIES.find((preset) => preset.id === id) ?? DIFFICULTIES[1]!;
