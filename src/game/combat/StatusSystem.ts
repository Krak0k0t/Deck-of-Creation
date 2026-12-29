/** Minimal temporary combat status effects attached to entities. */
import { Emitter } from '../core/events';
import type { EntitySystem, Owner } from '../entities/EntitySystem';

export type StatusKind = 'rooted' | 'weakened';

export interface StatusEffect {
  id: string;
  kind: StatusKind;
  ownerId: string;
  targetId: string;
  /** Number of target-side turn ends remaining before the status expires. */
  turnsRemaining: number;
  magnitude: number;
}

export class StatusSystem {
  private readonly byTarget = new Map<string, StatusEffect[]>();
  private nextId = 1;
  readonly events = new Emitter<{
    applied: StatusEffect;
    removed: StatusEffect;
  }>();

  apply(targetId: string, kind: StatusKind, ownerId: string, turns: number, magnitude = 1): StatusEffect {
    const list = this.byTarget.get(targetId) ?? [];
    const existing = list.find((s) => s.kind === kind);
    if (existing) {
      existing.turnsRemaining = Math.max(existing.turnsRemaining, turns);
      existing.magnitude = Math.max(existing.magnitude, magnitude);
      existing.ownerId = ownerId;
      this.events.emit('applied', existing);
      return existing;
    }
    const effect: StatusEffect = {
      id: `status-${this.nextId++}`,
      kind,
      ownerId,
      targetId,
      turnsRemaining: Math.max(1, turns),
      magnitude,
    };
    list.push(effect);
    this.byTarget.set(targetId, list);
    this.events.emit('applied', effect);
    return effect;
  }

  has(targetId: string, kind: StatusKind): boolean {
    return (this.byTarget.get(targetId) ?? []).some((s) => s.kind === kind && s.turnsRemaining > 0);
  }

  get(targetId: string, kind: StatusKind): StatusEffect | undefined {
    return (this.byTarget.get(targetId) ?? []).find((s) => s.kind === kind && s.turnsRemaining > 0);
  }

  list(targetId: string): readonly StatusEffect[] {
    return this.byTarget.get(targetId) ?? [];
  }

  clear(targetId: string) {
    const list = this.byTarget.get(targetId);
    if (!list) return;
    this.byTarget.delete(targetId);
    for (const effect of list) this.events.emit('removed', effect);
  }

  /** Decrements statuses on entities owned by `side`, removing expired ones. */
  tickOwner(side: Owner, entities: EntitySystem) {
    for (const [targetId, list] of [...this.byTarget.entries()]) {
      const entity = entities.get(targetId);
      if (!entity) {
        this.clear(targetId);
        continue;
      }
      if (entity.owner !== side) continue;
      const keep: StatusEffect[] = [];
      for (const effect of list) {
        effect.turnsRemaining -= 1;
        if (effect.turnsRemaining > 0) keep.push(effect);
        else this.events.emit('removed', effect);
      }
      if (keep.length > 0) this.byTarget.set(targetId, keep);
      else this.byTarget.delete(targetId);
    }
  }
}
