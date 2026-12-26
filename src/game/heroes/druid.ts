import type { HeroDefinition } from './HeroRegistry';

/** Task 01: stats and demo resource pools only; no Druid abilities yet. */
export const druid: HeroDefinition = {
  id: 'druid',
  stats: { maxHealth: 30, attack: 3, armor: 1, speed: 6.2 },
  radius: 0.55,
  resources: [
    { id: 'energy', icon: 'energy', max: 3, initial: 3, refillEachTurn: true },
    { id: 'essence', icon: 'essence', max: 10, initial: 4, refillEachTurn: false },
  ],
  abilities: [],
};
