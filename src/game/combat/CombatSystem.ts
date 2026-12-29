/**
 * Damage and healing primitives. Task 01 ships no attacks or abilities;
 * later combat actions resolve through these two methods.
 */
import { Emitter } from '../core/events';
import { distance, type Vec2 } from '../core/math';
import type { EntitySystem } from '../entities/EntitySystem';
import { StatusSystem } from './StatusSystem';

export interface DamageEvent {
  sourceId: string;
  targetId: string;
  amount: number;
  absorbed: number;
  killed: boolean;
}

export interface AttackEvent {
  sourceId: string;
  targetId: string;
  damage: DamageEvent;
}

export type AttackFailure = 'invalid' | 'dead' | 'outOfRange' | 'lineBlocked';

export type LineOfSightFn = (from: Vec2, to: Vec2) => boolean;

export class CombatSystem {
  readonly events = new Emitter<{
    damage: DamageEvent;
    heal: { targetId: string; amount: number };
    attack: AttackEvent;
  }>();

  constructor(
    private readonly entities: EntitySystem,
    readonly statuses = new StatusSystem(),
  ) {}

  checkAttack(
    attackerId: string,
    targetId: string,
    range: number,
    hasLineOfSight?: LineOfSightFn,
  ): AttackFailure | null {
    if (attackerId === targetId) return 'invalid';
    const attacker = this.entities.get(attackerId);
    const target = this.entities.get(targetId);
    if (!attacker?.stats || !target?.stats) return 'invalid';
    if (attacker.owner === target.owner || target.owner === 'neutral') return 'invalid';
    if (attacker.stats.health <= 0 || target.stats.health <= 0) return 'dead';
    if (distance(attacker.position, target.position) > range) return 'outOfRange';
    if (hasLineOfSight && !hasLineOfSight(attacker.position, target.position)) return 'lineBlocked';
    return null;
  }

  canAttack(attackerId: string, targetId: string, range: number, hasLineOfSight?: LineOfSightFn): boolean {
    return this.checkAttack(attackerId, targetId, range, hasLineOfSight) === null;
  }

  performAttack(
    attackerId: string,
    targetId: string,
    range: number,
    hasLineOfSight?: LineOfSightFn,
  ): { ok: true; damage: DamageEvent } | { ok: false; reason: AttackFailure } {
    const failure = this.checkAttack(attackerId, targetId, range, hasLineOfSight);
    if (failure) return { ok: false, reason: failure };
    const attacker = this.entities.get(attackerId)!;
    const weak = this.statuses.get(attackerId, 'weakened');
    const rawAttack = weak ? Math.max(1, attacker.stats!.attack - weak.magnitude) : attacker.stats!.attack;
    const damage = this.dealDamage(attackerId, targetId, rawAttack);
    if (!damage) return { ok: false, reason: 'invalid' };
    this.events.emit('attack', { sourceId: attackerId, targetId, damage });
    return { ok: true, damage };
  }

  dealDamage(sourceId: string, targetId: string, amount: number, ignoreArmor = false): DamageEvent | null {
    const target = this.entities.get(targetId);
    if (!target?.stats || target.stats.health <= 0 || amount <= 0) return null;
    const absorbed = ignoreArmor ? 0 : Math.min(amount, Math.max(0, target.stats.armor));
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
