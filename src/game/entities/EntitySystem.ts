import { Emitter } from '../core/events';
import type { Vec2 } from '../core/math';
import type { MotionState } from '../movement/MovementSystem';

export type Owner = 'player' | 'enemy' | 'neutral';
export type EntityKind = 'hero' | 'creature' | 'object' | 'spawn' | 'marker';

export interface Stats {
  maxHealth: number;
  health: number;
  attack: number;
  armor: number;
  speed: number;
}

export interface Entity {
  id: string;
  kind: EntityKind;
  owner: Owner;
  /** Archetype key, e.g. "druid", "blightWarden", "elderOak". */
  type: string;
  position: Vec2;
  facing: number;
  radius: number;
  selectable: boolean;
  abilities: string[];
  tags: string[];
  stats?: Stats;
  motion?: MotionState;
}

export interface EntityQuery {
  owner?: Owner;
  kind?: EntityKind;
  tag?: string;
}

export class EntitySystem {
  private readonly entities = new Map<string, Entity>();
  readonly events = new Emitter<{ added: Entity; removed: Entity; changed: Entity }>();

  add(entity: Entity): Entity {
    if (this.entities.has(entity.id)) throw new Error(`Duplicate entity id: ${entity.id}`);
    this.entities.set(entity.id, entity);
    this.events.emit('added', entity);
    return entity;
  }

  remove(id: string) {
    const entity = this.entities.get(id);
    if (!entity) return false;
    this.entities.delete(id);
    this.events.emit('removed', entity);
    return true;
  }

  get(id: string) {
    return this.entities.get(id);
  }

  touch(id: string) {
    const entity = this.entities.get(id);
    if (entity) this.events.emit('changed', entity);
  }

  values(): IterableIterator<Entity> {
    return this.entities.values();
  }

  all(): Entity[] {
    return [...this.entities.values()];
  }

  query({ owner, kind, tag }: EntityQuery): Entity[] {
    return this.all().filter(
      (entity) =>
        (!owner || entity.owner === owner) &&
        (!kind || entity.kind === kind) &&
        (!tag || entity.tags.includes(tag)),
    );
  }
}
