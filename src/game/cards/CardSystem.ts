/**
 * Card framework: definitions, an effect registry and a hand. Task 01 ships
 * no card definitions; new cards only need data plus (rarely) a new effect.
 */
import type { ResourceCost, ResourceSystem } from '../resources/ResourceSystem';
import type { HeroId } from '../heroes/HeroRegistry';

export type CardType = 'action' | 'spell' | 'order' | 'summon';

export interface CardEffectSpec {
  kind: string;
  params?: Record<string, number | string>;
}

export interface CardDefinition {
  id: string;
  type: CardType;
  heroId: HeroId | 'any';
  cost: ResourceCost;
  effects: CardEffectSpec[];
}

export interface CardContext {
  casterId: string;
  targetId?: string;
}

export type CardEffectHandler = (effect: CardEffectSpec, context: CardContext) => void;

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

export const HAND_SIZE = 5;

export class CardSystem {
  private cards: CardDefinition[] = [];

  constructor(
    private readonly resources: ResourceSystem,
    readonly effects = new CardEffectRegistry(),
  ) {}

  get hand(): readonly CardDefinition[] {
    return this.cards;
  }

  draw(card: CardDefinition) {
    if (this.cards.length >= HAND_SIZE) return false;
    this.cards.push(card);
    return true;
  }

  /** Pays the cost and runs every effect; nothing happens if it cannot resolve. */
  play(cardId: string, context: CardContext): boolean {
    const index = this.cards.findIndex((card) => card.id === cardId);
    const card = this.cards[index];
    if (!card || !card.effects.every((effect) => this.effects.get(effect.kind))) return false;
    if (!this.resources.spend(context.casterId, card.cost)) return false;
    this.cards.splice(index, 1);
    for (const effect of card.effects) this.effects.get(effect.kind)!(effect, context);
    return true;
  }
}
