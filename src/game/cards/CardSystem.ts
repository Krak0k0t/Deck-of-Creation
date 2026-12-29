/**
 * Card framework: definitions, effect registry, draw/hand/discard/exile zones,
 * and unique card instances so duplicates coexist safely in hand.
 */
import type { Vec2 } from '../core/math';
import { createRandom } from '../core/random';
import type { HeroId } from '../heroes/HeroRegistry';
import type { ResourceCost, ResourceSystem } from '../resources/ResourceSystem';

export type CardCategory = 'summon' | 'spell' | 'growth';
export type CardTargetMode = 'self' | 'enemy' | 'groundFree' | 'groundArea';

export interface CardEffectSpec {
  kind: string;
  params?: Record<string, number | string>;
}

export interface CardDefinition {
  id: string;
  category: CardCategory;
  heroId: HeroId | 'any';
  cost: ResourceCost;
  /** Translation keys for title and description. */
  nameKey: string;
  descKey: string;
  /** Identifier used by the UI/renderer to pick custom procedural artwork. */
  visual: string;
  targetMode: CardTargetMode;
  range?: number;
  radius?: number;
  effects: CardEffectSpec[];
}

export interface CardInstance {
  instanceId: string;
  definition: CardDefinition;
}

export interface CardContext {
  casterId: string;
  targetId?: string;
  targetPoint?: Vec2;
}

export type CardPlayFailure =
  | 'notInHand'
  | 'noEffect'
  | 'noEnergy'
  | 'battleOver'
  | 'notYourTurn'
  | 'outOfRange'
  | 'lineBlocked'
  | 'invalidTarget'
  | 'occupied'
  | 'alreadySummoned'
  | 'fullHealth'
  | 'duplicateSeed';

export type CardValidator = (card: CardDefinition, context: CardContext) => CardPlayFailure | null;
export type CardEffectHandler = (effect: CardEffectSpec, context: CardContext, card: CardDefinition) => void;

export class CardEffectRegistry {
  private readonly handlers = new Map<string, CardEffectHandler>();

  register(kind: string, handler: CardEffectHandler) {
    if (this.handlers.has(kind)) throw new Error(`Card effect already registered: ${kind}`);
    this.handlers.set(kind, handler);
  }

  get(kind: string) {
    return this.handlers.get(kind);
  }
}

export const STARTING_HAND_SIZE = 5;
export const TURN_DRAW_COUNT = 2;
export const MAX_HAND_SIZE = 7;

export function shuffleCards<T>(items: T[], seed?: number): T[] {
  const copy = [...items];
  const random = seed !== undefined ? createRandom(seed) : null;
  for (let i = copy.length - 1; i > 0; i--) {
    const j = random ? Math.floor(random.next() * (i + 1)) : Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export class CardSystem {
  private drawPileList: CardInstance[] = [];
  private handList: CardInstance[] = [];
  private discardPileList: CardInstance[] = [];
  private exilePileList: CardInstance[] = [];
  private nextInstance = 1;
  private shuffleSeed = 104729;

  constructor(
    private readonly resources: ResourceSystem,
    readonly effects = new CardEffectRegistry(),
  ) {}

  get drawPile(): readonly CardInstance[] {
    return this.drawPileList;
  }

  get hand(): readonly CardInstance[] {
    return this.handList;
  }

  get discardPile(): readonly CardInstance[] {
    return this.discardPileList;
  }

  get exilePile(): readonly CardInstance[] {
    return this.exilePileList;
  }

  /** Replaces all zones with a shuffled deck of fresh card instances. */
  loadDeck(definitions: readonly CardDefinition[], seed?: number) {
    this.drawPileList = [];
    this.handList = [];
    this.discardPileList = [];
    this.exilePileList = [];
    this.nextInstance = 1;
    const instances = definitions.map((definition) => ({
      instanceId: `${definition.id}#${this.nextInstance++}`,
      definition,
    }));
    this.drawPileList = shuffleCards(instances, seed);
    if (seed !== undefined) this.shuffleSeed = seed + 31;
  }

  private reshuffleDiscard() {
    if (this.discardPileList.length === 0) return;
    this.drawPileList = shuffleCards(this.discardPileList, this.shuffleSeed);
    this.shuffleSeed += 97;
    this.discardPileList = [];
  }

  /** Draws up to `count` cards, reshuffling discard when needed and capping at MAX_HAND_SIZE. */
  draw(count = 1): CardInstance[] {
    const drawn: CardInstance[] = [];
    for (let i = 0; i < count; i++) {
      if (this.handList.length >= MAX_HAND_SIZE) break;
      if (this.drawPileList.length === 0) this.reshuffleDiscard();
      const card = this.drawPileList.shift();
      if (!card) break;
      this.handList.push(card);
      drawn.push(card);
    }
    return drawn;
  }

  findInHand(instanceId: string): CardInstance | undefined {
    return this.handList.find((c) => c.instanceId === instanceId);
  }

  /** Validates, pays resource cost, discards, and resolves a specific card instance. */
  playInstance(
    instanceId: string,
    context: CardContext,
    validate?: CardValidator,
  ): { ok: true; card: CardInstance } | { ok: false; reason: CardPlayFailure } {
    const index = this.handList.findIndex((c) => c.instanceId === instanceId);
    const instance = this.handList[index];
    if (!instance) return { ok: false, reason: 'notInHand' };
    const card = instance.definition;
    if (!card.effects.every((effect) => this.effects.get(effect.kind))) {
      return { ok: false, reason: 'noEffect' };
    }
    if (validate) {
      const invalid = validate(card, context);
      if (invalid) return { ok: false, reason: invalid };
    }
    if (!this.resources.canAfford(context.casterId, card.cost)) {
      return { ok: false, reason: 'noEnergy' };
    }
    if (!this.resources.spend(context.casterId, card.cost)) {
      return { ok: false, reason: 'noEnergy' };
    }
    // Remove from hand and move to discard before running effects to prevent re-entrant double play.
    this.handList.splice(index, 1);
    this.discardPileList.push(instance);
    for (const effect of card.effects) {
      this.effects.get(effect.kind)!(effect, context, card);
    }
    return { ok: true, card: instance };
  }
}
