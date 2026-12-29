/** First playable Druid deck: 5 distinct cards (2 copies each = 10 cards). */
import type { CardDefinition } from './CardSystem';

export const ROOT_GUARDIAN_CARD_ID = 'root-guardian';
export const ENTANGLING_ROOTS_CARD_ID = 'entangling-roots';
export const SEED_OF_LIFE_CARD_ID = 'seed-of-life';
export const SPORE_CLOUD_CARD_ID = 'spore-cloud';
export const BREATH_OF_THE_GROVE_CARD_ID = 'breath-of-the-grove';

export const ROOT_GUARDIAN_RANGE = 4;
export const ROOT_GUARDIAN_ATTACK_RANGE = 2.2;
export const ROOT_GUARDIAN_INTERCEPT_RANGE = 2.8;
export const ENTANGLING_ROOTS_RANGE = 7;
export const SEED_OF_LIFE_RANGE = 6;
export const SPORE_CLOUD_RANGE = 7;
export const SPORE_CLOUD_RADIUS = 3;
export const BREATH_PLANT_BONUS_RANGE = 4;

export const DRUID_CARDS: Record<string, CardDefinition> = {
  [ROOT_GUARDIAN_CARD_ID]: {
    id: ROOT_GUARDIAN_CARD_ID,
    category: 'summon',
    heroId: 'druid',
    cost: { energy: 3 },
    nameKey: 'cardRootGuardian',
    descKey: 'cardRootGuardianDesc',
    visual: 'rootGuardian',
    targetMode: 'groundFree',
    range: ROOT_GUARDIAN_RANGE,
    effects: [{ kind: 'summonRootGuardian', params: { health: 14, armor: 2, attack: 3, speed: 2 } }],
  },
  [ENTANGLING_ROOTS_CARD_ID]: {
    id: ENTANGLING_ROOTS_CARD_ID,
    category: 'spell',
    heroId: 'druid',
    cost: { energy: 2 },
    nameKey: 'cardEntanglingRoots',
    descKey: 'cardEntanglingRootsDesc',
    visual: 'entanglingRoots',
    targetMode: 'enemy',
    range: ENTANGLING_ROOTS_RANGE,
    effects: [
      { kind: 'damageTarget', params: { amount: 3 } },
      { kind: 'applyStatus', params: { status: 'rooted', turns: 1, magnitude: 1 } },
    ],
  },
  [SEED_OF_LIFE_CARD_ID]: {
    id: SEED_OF_LIFE_CARD_ID,
    category: 'growth',
    heroId: 'druid',
    cost: { energy: 1 },
    nameKey: 'cardSeedOfLife',
    descKey: 'cardSeedOfLifeDesc',
    visual: 'seedOfLife',
    targetMode: 'groundFree',
    range: SEED_OF_LIFE_RANGE,
    effects: [{ kind: 'plantSeed', params: { health: 3 } }],
  },
  [SPORE_CLOUD_CARD_ID]: {
    id: SPORE_CLOUD_CARD_ID,
    category: 'spell',
    heroId: 'druid',
    cost: { energy: 2 },
    nameKey: 'cardSporeCloud',
    descKey: 'cardSporeCloudDesc',
    visual: 'sporeCloud',
    targetMode: 'groundArea',
    range: SPORE_CLOUD_RANGE,
    radius: SPORE_CLOUD_RADIUS,
    effects: [{ kind: 'sporeArea', params: { amount: 2, radius: SPORE_CLOUD_RADIUS, turns: 1, weakAmount: 1 } }],
  },
  [BREATH_OF_THE_GROVE_CARD_ID]: {
    id: BREATH_OF_THE_GROVE_CARD_ID,
    category: 'spell',
    heroId: 'druid',
    cost: { energy: 2 },
    nameKey: 'cardBreathOfTheGrove',
    descKey: 'cardBreathOfTheGroveDesc',
    visual: 'breathOfTheGrove',
    targetMode: 'self',
    effects: [{ kind: 'healHero', params: { amount: 5, plantBonus: 1, plantRange: BREATH_PLANT_BONUS_RANGE } }],
  },
};

export function buildDruidDeck(): CardDefinition[] {
  const ordered = [
    DRUID_CARDS[ROOT_GUARDIAN_CARD_ID]!,
    DRUID_CARDS[ENTANGLING_ROOTS_CARD_ID]!,
    DRUID_CARDS[SEED_OF_LIFE_CARD_ID]!,
    DRUID_CARDS[SPORE_CLOUD_CARD_ID]!,
    DRUID_CARDS[BREATH_OF_THE_GROVE_CARD_ID]!,
  ];
  return ordered.flatMap((card) => [card, card]);
}
