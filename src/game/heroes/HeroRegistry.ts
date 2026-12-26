/**
 * Heroes are data plus an optional mechanic with lifecycle hooks, so a new
 * hero never requires changes to the shared turn, resource or combat code.
 */
import type { EntitySystem, Stats } from '../entities/EntitySystem';
import type { ResourceDefinition, ResourceSystem } from '../resources/ResourceSystem';
import { druid } from './druid';

export type HeroId = 'druid' | 'mage' | 'engineer' | 'necromancer' | 'demonologist' | 'psionic';

export interface HeroContext {
  heroEntityId: string;
  entities: EntitySystem;
  resources: ResourceSystem;
  round: number;
}

export interface HeroMechanic {
  onTurnStart?(context: HeroContext): void;
  onTurnEnd?(context: HeroContext): void;
}

export interface HeroDefinition {
  id: HeroId;
  stats: Omit<Stats, 'health'>;
  radius: number;
  resources: ResourceDefinition[];
  abilities: string[];
  createMechanic?: () => HeroMechanic;
}

export class HeroRegistry {
  private readonly heroes = new Map<HeroId, HeroDefinition>();

  constructor(initial: HeroDefinition[] = []) {
    initial.forEach((hero) => this.register(hero));
  }

  register(hero: HeroDefinition) {
    if (this.heroes.has(hero.id)) throw new Error(`Hero already registered: ${hero.id}`);
    this.heroes.set(hero.id, hero);
  }

  get(id: HeroId): HeroDefinition {
    const hero = this.heroes.get(id);
    if (!hero) throw new Error(`Unknown hero: ${id}`);
    return hero;
  }

  list() {
    return [...this.heroes.values()];
  }
}

export const createHeroRegistry = () => new HeroRegistry([druid]);
