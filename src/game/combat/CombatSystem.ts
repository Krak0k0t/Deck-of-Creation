/**
 * Damage and healing primitives. Task 01 ships no attacks or abilities;
 * later combat actions resolve through these two methods.
 */
import { Emitter } from '../core/events';
import type { EntitySystem } from '../entities/EntitySystem';

export interface DamageEvent {
  sourceId: string;
  targetId: string;
  amount: number;
  absorbed: number;
  killed: boolean;
}

export class CombatSystem {
  readonly events = new Emitter<{ damage: DamageEvent; heal: { targetId: string; amount: number } }>();

  constructor(private readonly entities: EntitySystem) {}

  dealDamage(sourceId: string, targetId: string, amount: number): DamageEvent | null {
    const target = this.entities.get(targetId);
    if (!target?.stats || target.stats.health <= 0 || amount <= 0) return null;
    const absorbed = Math.min(amount, Math.max(0, target.stats.armor));
    const dealt = Math.min(target.stats.health, amount - absorbed);
    target.stats.health -= dealt;
    const event = { sourceId, targetId, amount: dealt, absorbed, killed: target.stats.health === 0 };
    this.events.emit('damage', event);
    this.entities.touch(targetId);
    return event;
  }

  heal(targetId: string, amount: number) {
    const target = this.entities.get(targetId);
    if (!target?.stats || target.stats.health <= 0 || amount <= 0) return 0;
    const healed = Math.min(amount, target.stats.maxHealth - target.stats.health);
    target.stats.health += healed;
    if (healed > 0) {
      this.events.emit('heal', { targetId, amount: healed });
      this.entities.touch(targetId);
    }
    return healed;
  }
}
