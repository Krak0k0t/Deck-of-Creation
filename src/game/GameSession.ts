/** Composes the game systems for one chapter. No rendering, no storage. */
import { ArenaSystem } from './arena/ArenaSystem';
import { FogOfWar } from './arena/FogOfWar';
import { ENEMY_SPAWN, PLAYER_SPAWN, POSITION_MARKERS, type ObjectKind } from './arena/layout';
import {
  CardSystem,
  STARTING_HAND_SIZE,
  TURN_DRAW_COUNT,
  type CardContext,
  type CardDefinition,
  type CardInstance,
  type CardPlayFailure,
} from './cards/CardSystem';
import {
  buildDruidDeck,
  ROOT_GUARDIAN_ATTACK_RANGE,
  ROOT_GUARDIAN_INTERCEPT_RANGE,
} from './cards/druidDeck';
import { CombatSystem, type AttackFailure, type DamageEvent } from './combat/CombatSystem';
import { StatusSystem, type StatusKind } from './combat/StatusSystem';
import { Emitter } from './core/events';
import { distance, type Vec2 } from './core/math';
import { getDifficulty, type DifficultyId } from './difficulty';
import { EntitySystem, type Entity } from './entities/EntitySystem';
import { createHeroRegistry, type HeroContext, type HeroId, type HeroMechanic, type HeroRegistry } from './heroes/HeroRegistry';
import { createMotion, MovementSystem } from './movement/MovementSystem';
import { ResourceSystem } from './resources/ResourceSystem';
import { TurnSystem, type TurnState } from './turns/TurnSystem';

export const HERO_ID = 'hero';
export const ENEMY_ID = 'blight-warden';
export const HERO_ATTACK_RANGE = 4.2;
export const ENEMY_ATTACK_RANGE = 3.4;
export const ENEMY_MOVE_BUDGET = 6.0;
export const ROOT_GUARDIAN_RADIUS = 0.65;

const ENEMY_THINK_SECONDS = 0.22;
const ENEMY_RECOVER_MOVE_SECONDS = 0.2;
const ENEMY_RECOVER_ATTACK_SECONDS = 0.45;

export type BattleOutcome = 'ongoing' | 'victory' | 'defeat';

type EnemyPhase = 'idle' | 'thinking' | 'moving' | 'recovering';

interface EnemyTurnState {
  phase: EnemyPhase;
  timer: number;
  moveLeft: number;
  hasAttacked: boolean;
}

interface PlantState {
  stage: 'seed' | 'sprout';
  plantedRound: number;
  sproutedRound?: number;
}

/** Arena objects the player can select; `interactive` ones gain combat uses later. */
const SELECTABLE_OBJECTS: Partial<Record<ObjectKind, { interactive: boolean }>> = {
  elderOak: { interactive: true },
  moonSpring: { interactive: true },
  mushrooms: { interactive: true },
  dewPlant: { interactive: true },
  boulder: { interactive: true },
  standingStone: { interactive: true },
  brazier: { interactive: true },
  wagon: { interactive: true },
  ruin: { interactive: false },
  totem: { interactive: false },
  thorns: { interactive: false },
};

export interface SessionSnapshot {
  hero: { x: number; z: number; facing: number; health?: number };
  enemy?: { x: number; z: number; facing: number; health: number };
  round: number;
  resources: Record<string, number>;
  explored: string;
}

export interface SessionOptions {
  heroId?: HeroId;
  difficulty: DifficultyId;
  snapshot?: SessionSnapshot | null;
  registry?: HeroRegistry;
  arena?: ArenaSystem;
  deckSeed?: number;
}

export interface CardEffectEvent {
  cardId: string;
  visual: string;
  casterId: string;
  targetId?: string;
  targetPoint?: Vec2;
  radius?: number;
  amount?: number;
}

export interface SessionEvents {
  turn: TurnState;
  jumpStarted: { entityId: string };
  jumpLanded: { entityId: string };
  outcome: BattleOutcome;
  cardsChanged: void;
  cardEffect: CardEffectEvent;
  plantGrew: { entityId: string; position: Vec2 };
  essenceGained: { entityId: string; amount: number; position: Vec2 };
  intercepted: { guardianId: string; attackerId: string; targetId: string };
}

const headingTo = (from: Vec2, to: Vec2) => Math.atan2(to.x - from.x, to.z - from.z);

export class GameSession {
  readonly arena: ArenaSystem;
  readonly entities = new EntitySystem();
  readonly resources = new ResourceSystem();
  readonly statuses = new StatusSystem();
  readonly combat = new CombatSystem(this.entities, this.statuses);
  readonly cards = new CardSystem(this.resources);
  readonly turns: TurnSystem;
  readonly movement: MovementSystem;
  readonly fog = new FogOfWar();
  readonly events = new Emitter<SessionEvents>();
  private readonly mechanic: HeroMechanic;
  private readonly hasLos = (from: Vec2, to: Vec2) => this.arena.hasLineOfSight(from, to);
  private readonly plants = new Map<string, PlantState>();
  private battleOutcome: BattleOutcome = 'ongoing';
  private heroAttacked = false;
  private enemyTurn: EnemyTurnState = { phase: 'idle', timer: 0, moveLeft: 0, hasAttacked: false };
  private lastReveal: Vec2 | null = null;
  private nextSpawnIndex = 1;

  constructor({ heroId = 'druid', difficulty, snapshot = null, registry, arena, deckSeed }: SessionOptions) {
    this.arena = arena ?? new ArenaSystem();
    const hero = (registry ?? createHeroRegistry()).get(heroId);
    this.mechanic = hero.createMechanic?.() ?? {};
    this.turns = new TurnSystem(snapshot?.round ?? 1);

    this.movement = new MovementSystem({
      isWalkable: (x, z, radius) => this.arena.isWalkable(x, z, radius),
      isBlockedDynamic: (x, z, radius, excludeId) => {
        for (const entity of this.entities.values()) {
          if (entity.id === excludeId) continue;
          // Hero blocks other actors (like enemy AI); legacy findPath calls without excludeId ignore hero at start.
          if (entity.kind !== 'creature' && !(entity.kind === 'hero' && excludeId !== undefined)) continue;
          if (entity.stats && entity.stats.health <= 0) continue;
          const reach = entity.radius + radius;
          const dx = entity.position.x - x;
          const dz = entity.position.z - z;
          if (dx * dx + dz * dz < reach * reach) return true;
        }
        return false;
      },
    });

    const start = snapshot?.hero ?? { ...PLAYER_SPAWN, facing: headingTo(PLAYER_SPAWN, ENEMY_SPAWN) };
    const startHealth = Math.max(0, Math.min(hero.stats.maxHealth, snapshot?.hero.health ?? hero.stats.maxHealth));
    this.entities.add({
      id: HERO_ID,
      kind: 'hero',
      owner: 'player',
      type: hero.id,
      position: { x: start.x, z: start.z },
      facing: start.facing,
      radius: hero.radius,
      selectable: true,
      abilities: [...hero.abilities],
      tags: [],
      stats: { ...hero.stats, health: startHealth },
      motion: createMotion(hero.stats.speed),
    });
    this.resources.register(HERO_ID, hero.resources);
    for (const [id, value] of Object.entries(snapshot?.resources ?? {})) this.resources.set(HERO_ID, id, value);

    const preset = getDifficulty(difficulty);
    const enemyMaxHealth = Math.round(24 * preset.enemyHealth);
    const enemySnap = snapshot?.enemy;
    const enemyHealth = Math.max(0, Math.min(enemyMaxHealth, enemySnap?.health ?? enemyMaxHealth));
    const enemyPos = enemySnap ? { x: enemySnap.x, z: enemySnap.z } : { ...ENEMY_SPAWN };
    const enemySpeed = 4.5;
    this.entities.add({
      id: ENEMY_ID,
      kind: 'creature',
      owner: 'enemy',
      type: 'blightWarden',
      position: enemyPos,
      facing: enemySnap?.facing ?? headingTo(enemyPos, start),
      radius: 0.9,
      selectable: true,
      abilities: [],
      tags: ['test'],
      stats: {
        maxHealth: enemyMaxHealth,
        health: enemyHealth,
        attack: Math.round(4 * preset.enemyAttack),
        armor: 1,
        speed: enemySpeed,
      },
      motion: createMotion(enemySpeed),
    });
    this.addSpawnsAndMarkers();
    this.addArenaObjects();
    this.registerCardEffects();
    this.cards.loadDeck(buildDruidDeck(), deckSeed);
    this.cards.draw(STARTING_HAND_SIZE);

    if (snapshot?.explored) this.fog.restore(snapshot.explored);
    this.revealAroundHero();

    this.combat.events.on('damage', (event) => {
      const target = this.entities.get(event.targetId);
      if (event.killed && target) {
        this.statuses.clear(event.targetId);
        if (target.tags.includes('plant')) {
          this.plants.delete(target.id);
          this.entities.remove(target.id);
        }
        this.checkOutcome();
      }
    });

    this.turns.events.on('turnStarted', (turn) => {
      if (this.battleOutcome !== 'ongoing') return;
      if (turn.side === 'player') {
        this.heroAttacked = false;
        this.enemyTurn = { phase: 'idle', timer: 0, moveLeft: 0, hasAttacked: false };
        this.resources.startTurn(HERO_ID);
        this.tickPlantsAtTurnStart(turn.round);
        this.cards.draw(TURN_DRAW_COUNT);
        this.mechanic.onTurnStart?.(this.heroContext());
        this.events.emit('cardsChanged', undefined);
      } else {
        this.movement.stop(this.hero as Required<Entity>);
        this.beginEnemyTurn();
      }
      this.events.emit('turn', turn);
    });

    this.checkOutcome();
  }

  get hero(): Entity {
    return this.entities.get(HERO_ID)!;
  }

  get enemy(): Entity | undefined {
    return this.entities.get(ENEMY_ID);
  }

  get outcome(): BattleOutcome {
    return this.battleOutcome;
  }

  get canHeroAttack(): boolean {
    return this.battleOutcome === 'ongoing' && this.turns.current.side === 'player' && !this.heroAttacked;
  }

  get rootGuardian(): Entity | undefined {
    return this.entities
      .query({ owner: 'player', kind: 'creature' })
      .find((e) => e.type === 'rootGuardian' && (e.stats?.health ?? 0) > 0);
  }

  get hand(): readonly CardInstance[] {
    return this.cards.hand;
  }

  private heroContext(): HeroContext {
    return { heroEntityId: HERO_ID, entities: this.entities, resources: this.resources, round: this.turns.current.round };
  }

  private addSpawnsAndMarkers() {
    const spawns = [
      { id: 'spawn-player', owner: 'player' as const, type: 'heroSpawn', position: PLAYER_SPAWN },
      { id: 'spawn-enemy', owner: 'enemy' as const, type: 'enemySpawn', position: ENEMY_SPAWN },
    ];
    for (const spawn of spawns) {
      this.entities.add({ ...spawn, kind: 'spawn', facing: 0, radius: 1.6, selectable: true, abilities: [], tags: [] });
    }
    for (const marker of POSITION_MARKERS) {
      this.entities.add({
        id: marker.id,
        kind: 'marker',
        owner: marker.side,
        type: 'positionMarker',
        position: { x: marker.x, z: marker.z },
        facing: 0,
        radius: 0.9,
        selectable: true,
        abilities: [],
        tags: [],
      });
    }
  }

  private addArenaObjects() {
    for (const object of this.arena.objects) {
      const info = SELECTABLE_OBJECTS[object.kind];
      if (!info) continue;
      this.entities.add({
        id: object.id,
        kind: 'object',
        owner: 'neutral',
        type: object.kind,
        position: { x: object.x, z: object.z },
        facing: object.rotation,
        radius: object.radius,
        selectable: true,
        abilities: [],
        tags: info.interactive ? ['interactive'] : [],
      });
    }
  }

  /* ----- card effects & plant ecosystem ----- */

  private isOccupiedByActor(x: number, z: number, radius: number): boolean {
    for (const entity of this.entities.values()) {
      if (entity.kind !== 'hero' && entity.kind !== 'creature') continue;
      if (entity.stats && entity.stats.health <= 0) continue;
      const reach = entity.radius + radius;
      if (Math.hypot(entity.position.x - x, entity.position.z - z) < reach) return true;
    }
    return false;
  }

  private hasPlantAt(x: number, z: number, minDistance = 1.15): boolean {
    for (const entity of this.entities.values()) {
      if (!entity.tags.includes('plant')) continue;
      if ((entity.stats?.health ?? 0) <= 0) continue;
      if (Math.hypot(entity.position.x - x, entity.position.z - z) < minDistance) return true;
    }
    return false;
  }

  private hasNearbyPlant(origin: Vec2, range: number): boolean {
    for (const entity of this.entities.values()) {
      if (entity.owner !== 'player' || !entity.tags.includes('plant')) continue;
      if ((entity.stats?.health ?? 0) <= 0) continue;
      if (distance(origin, entity.position) <= range) return true;
    }
    return false;
  }

  private registerCardEffects() {
    const effects = this.cards.effects;

    effects.register('summonRootGuardian', (effect, context, card) => {
      const point = context.targetPoint!;
      const id = `root-guardian-${this.nextSpawnIndex++}`;
      const maxHealth = Number(effect.params?.health ?? 14);
      const armor = Number(effect.params?.armor ?? 2);
      const attack = Number(effect.params?.attack ?? 3);
      const speed = Number(effect.params?.speed ?? 2);
      const enemy = this.livingEnemies()[0];
      this.entities.add({
        id,
        kind: 'creature',
        owner: 'player',
        type: 'rootGuardian',
        position: { x: point.x, z: point.z },
        facing: enemy ? headingTo(point, enemy.position) : this.hero.facing,
        radius: ROOT_GUARDIAN_RADIUS,
        selectable: true,
        abilities: [],
        tags: ['summon', 'defender'],
        stats: { maxHealth, health: maxHealth, attack, armor, speed },
        motion: createMotion(speed),
      });
      this.events.emit('cardEffect', {
        cardId: card.id,
        visual: card.visual,
        casterId: context.casterId,
        targetId: id,
        targetPoint: { ...point },
      });
    });

    effects.register('damageTarget', (effect, context, card) => {
      const targetId = context.targetId!;
      const amount = Number(effect.params?.amount ?? 0);
      const damage = this.combat.dealDamage(context.casterId, targetId, amount, true);
      if (damage) {
        const target = this.entities.get(targetId);
        this.events.emit('cardEffect', {
          cardId: card.id,
          visual: card.visual,
          casterId: context.casterId,
          targetId,
          targetPoint: target ? { ...target.position } : undefined,
          amount: damage.amount,
        });
      }
    });

    effects.register('applyStatus', (effect, context) => {
      const targetId = context.targetId!;
      const target = this.entities.get(targetId);
      if (!target?.stats || target.stats.health <= 0) return;
      const status = String(effect.params?.status ?? 'rooted') as StatusKind;
      const turns = Number(effect.params?.turns ?? 1);
      const magnitude = Number(effect.params?.magnitude ?? 1);
      this.statuses.apply(targetId, status, context.casterId, turns, magnitude);
    });

    effects.register('plantSeed', (effect, context, card) => {
      const point = context.targetPoint!;
      const id = `life-seed-${this.nextSpawnIndex++}`;
      const maxHealth = Number(effect.params?.health ?? 3);
      this.entities.add({
        id,
        kind: 'object',
        owner: 'player',
        type: 'lifeSeed',
        position: { x: point.x, z: point.z },
        facing: 0,
        radius: 0.45,
        selectable: true,
        abilities: [],
        tags: ['plant', 'seed', 'interactive'],
        stats: { maxHealth, health: maxHealth, attack: 0, armor: 0, speed: 0 },
      });
      this.plants.set(id, { stage: 'seed', plantedRound: this.turns.current.round });
      this.events.emit('cardEffect', {
        cardId: card.id,
        visual: card.visual,
        casterId: context.casterId,
        targetId: id,
        targetPoint: { ...point },
      });
    });

    effects.register('sporeArea', (effect, context, card) => {
      const point = context.targetPoint!;
      const radius = Number(effect.params?.radius ?? 3);
      const amount = Number(effect.params?.amount ?? 2);
      const turns = Number(effect.params?.turns ?? 1);
      const weakAmount = Number(effect.params?.weakAmount ?? 1);
      for (const foe of this.livingEnemies()) {
        if (distance(point, foe.position) <= radius) {
          this.combat.dealDamage(context.casterId, foe.id, amount, true);
          if ((foe.stats?.health ?? 0) > 0) {
            this.statuses.apply(foe.id, 'weakened', context.casterId, turns, weakAmount);
          }
        }
      }
      this.events.emit('cardEffect', {
        cardId: card.id,
        visual: card.visual,
        casterId: context.casterId,
        targetPoint: { ...point },
        radius,
        amount,
      });
    });

    effects.register('healHero', (effect, context, card) => {
      const base = Number(effect.params?.amount ?? 5);
      const plantBonus = Number(effect.params?.plantBonus ?? 1);
      const plantRange = Number(effect.params?.plantRange ?? 4);
      const bonus = this.hasNearbyPlant(this.hero.position, plantRange) ? plantBonus : 0;
      const healed = this.combat.heal(HERO_ID, base + bonus);
      this.events.emit('cardEffect', {
        cardId: card.id,
        visual: card.visual,
        casterId: context.casterId,
        targetId: HERO_ID,
        targetPoint: { ...this.hero.position },
        amount: healed,
      });
    });
  }

  private tickPlantsAtTurnStart(round: number) {
    for (const [id, plant] of [...this.plants.entries()]) {
      const entity = this.entities.get(id);
      if (!entity || (entity.stats?.health ?? 0) <= 0) {
        this.plants.delete(id);
        continue;
      }
      if (plant.stage === 'seed' && round > plant.plantedRound) {
        plant.stage = 'sprout';
        plant.sproutedRound = round;
        entity.type = 'lifeSprout';
        entity.tags = ['plant', 'sprout', 'interactive'];
        if (entity.stats) {
          entity.stats.maxHealth = 4;
          entity.stats.health = 4;
        }
        this.entities.touch(id);
        this.events.emit('plantGrew', { entityId: id, position: { ...entity.position } });
      } else if (plant.stage === 'sprout' && round > (plant.sproutedRound ?? plant.plantedRound)) {
        this.resources.gain(HERO_ID, 'essence', 1);
        this.events.emit('essenceGained', { entityId: id, amount: 1, position: { ...entity.position } });
      }
    }
  }

  private validateCardTarget(card: CardDefinition, context: CardContext): CardPlayFailure | null {
    if (this.battleOutcome !== 'ongoing') return 'battleOver';
    if (this.turns.current.side !== 'player') return 'notYourTurn';

    if (card.targetMode === 'self') {
      const stats = this.hero.stats!;
      if (stats.health >= stats.maxHealth) return 'fullHealth';
      return null;
    }

    if (card.targetMode === 'enemy') {
      if (!context.targetId) return 'invalidTarget';
      const target = this.entities.get(context.targetId);
      if (!target || target.owner !== 'enemy' || target.kind !== 'creature' || (target.stats?.health ?? 0) <= 0) {
        return 'invalidTarget';
      }
      const range = card.range ?? HERO_ATTACK_RANGE;
      if (distance(this.hero.position, target.position) > range) return 'outOfRange';
      if (!this.hasLos(this.hero.position, target.position)) return 'lineBlocked';
      return null;
    }

    const point = context.targetPoint;
    if (!point) return 'invalidTarget';
    const range = card.range ?? 6;
    if (distance(this.hero.position, point) > range) return 'outOfRange';

    if (card.targetMode === 'groundArea') {
      if (!this.arena.isWalkable(point.x, point.z, 0.25)) return 'invalidTarget';
      return null;
    }

    // groundFree (Root Guardian summon or Seed of Life)
    if (card.id === 'root-guardian') {
      if (this.rootGuardian) return 'alreadySummoned';
      if (!this.arena.isWalkable(point.x, point.z, ROOT_GUARDIAN_RADIUS)) return 'occupied';
      if (this.isOccupiedByActor(point.x, point.z, ROOT_GUARDIAN_RADIUS)) return 'occupied';
      if (!this.hasLos(this.hero.position, point)) return 'lineBlocked';
      return null;
    }

    // Seed of Life
    if (!this.arena.isWalkable(point.x, point.z, 0.45)) return 'occupied';
    if (this.isOccupiedByActor(point.x, point.z, 0.45)) return 'occupied';
    if (this.hasPlantAt(point.x, point.z, 1.15)) return 'duplicateSeed';
    if (!this.hasLos(this.hero.position, point)) return 'lineBlocked';
    return null;
  }

  checkCardPlay(instanceId: string, target: { targetId?: string; targetPoint?: Vec2 } = {}): CardPlayFailure | null {
    if (this.battleOutcome !== 'ongoing') return 'battleOver';
    if (this.turns.current.side !== 'player') return 'notYourTurn';
    const instance = this.cards.findInHand(instanceId);
    if (!instance) return 'notInHand';
    if (!this.resources.canAfford(HERO_ID, instance.definition.cost)) return 'noEnergy';
    if (instance.definition.targetMode !== 'self' && !target.targetId && !target.targetPoint) return null;
    return this.validateCardTarget(instance.definition, { casterId: HERO_ID, ...target });
  }

  playCard(
    instanceId: string,
    target: { targetId?: string; targetPoint?: Vec2 } = {},
  ): { ok: true; card: CardInstance } | { ok: false; reason: CardPlayFailure } {
    if (this.battleOutcome !== 'ongoing') return { ok: false, reason: 'battleOver' };
    if (this.turns.current.side !== 'player') return { ok: false, reason: 'notYourTurn' };
    const result = this.cards.playInstance(
      instanceId,
      { casterId: HERO_ID, ...target },
      (card, context) => this.validateCardTarget(card, context),
    );
    if (result.ok) {
      if (target.targetPoint) this.hero.facing = headingTo(this.hero.position, target.targetPoint);
      else if (target.targetId) {
        const entity = this.entities.get(target.targetId);
        if (entity) this.hero.facing = headingTo(this.hero.position, entity.position);
      }
      this.events.emit('cardsChanged', undefined);
    }
    return result;
  }

  private runGuardianDefense() {
    const guardian = this.rootGuardian;
    if (!guardian?.stats || guardian.stats.health <= 0) return;
    for (const foe of this.livingEnemies()) {
      if (this.combat.canAttack(guardian.id, foe.id, ROOT_GUARDIAN_ATTACK_RANGE, this.hasLos)) {
        guardian.facing = headingTo(guardian.position, foe.position);
        this.combat.performAttack(guardian.id, foe.id, ROOT_GUARDIAN_ATTACK_RANGE, this.hasLos);
        break;
      }
    }
  }

  private revealAroundHero() {
    const { position } = this.hero;
    if (this.lastReveal && distance(this.lastReveal, position) < 0.35) return false;
    this.fog.reveal(position.x, position.z);
    this.lastReveal = { ...position };
    return true;
  }

  private livingEnemies(): Entity[] {
    return this.entities.query({ owner: 'enemy', kind: 'creature' }).filter((e) => (e.stats?.health ?? 0) > 0);
  }

  checkOutcome(): BattleOutcome {
    if (this.battleOutcome !== 'ongoing') return this.battleOutcome;
    const heroAlive = (this.hero.stats?.health ?? 0) > 0;
    const next: BattleOutcome = !heroAlive ? 'defeat' : this.livingEnemies().length === 0 ? 'victory' : 'ongoing';
    if (next !== 'ongoing') {
      this.battleOutcome = next;
      this.enemyTurn = { phase: 'idle', timer: 0, moveLeft: 0, hasAttacked: false };
      this.movement.stop(this.hero as Required<Entity>);
      const enemy = this.enemy;
      if (enemy?.motion) this.movement.stop(enemy as Required<Entity>);
      this.events.emit('outcome', next);
    }
    return this.battleOutcome;
  }

  /* ----- enemy tactical AI ----- */

  private beginEnemyTurn() {
    const enemy = this.enemy;
    if (!enemy?.stats || enemy.stats.health <= 0) {
      this.checkOutcome();
      return;
    }
    this.enemyTurn = {
      phase: 'thinking',
      timer: ENEMY_THINK_SECONDS,
      moveLeft: ENEMY_MOVE_BUDGET,
      hasAttacked: false,
    };
  }

  private enemyTryAttack(enemy: Entity): boolean {
    const hero = this.hero;
    if (this.combat.canAttack(enemy.id, hero.id, ENEMY_ATTACK_RANGE, this.hasLos)) {
      enemy.facing = headingTo(enemy.position, hero.position);
      // Root Guardian nearby intercepts attacks aimed at the Druid.
      const guardian = this.rootGuardian;
      if (guardian && distance(guardian.position, hero.position) <= ROOT_GUARDIAN_INTERCEPT_RANGE) {
        this.events.emit('intercepted', { guardianId: guardian.id, attackerId: enemy.id, targetId: hero.id });
        this.combat.performAttack(enemy.id, guardian.id, Math.max(ENEMY_ATTACK_RANGE, distance(enemy.position, guardian.position) + 0.1), this.hasLos);
      } else {
        this.combat.performAttack(enemy.id, hero.id, ENEMY_ATTACK_RANGE, this.hasLos);
      }
      return true;
    }
    const guardian = this.rootGuardian;
    if (guardian && this.combat.canAttack(enemy.id, guardian.id, ENEMY_ATTACK_RANGE, this.hasLos)) {
      enemy.facing = headingTo(enemy.position, guardian.position);
      this.combat.performAttack(enemy.id, guardian.id, ENEMY_ATTACK_RANGE, this.hasLos);
      return true;
    }
    // Destroy an adjacent Druid plant if no hero/guardian is within reach.
    const plant = this.entities
      .query({ owner: 'player', kind: 'object' })
      .find((e) => e.tags.includes('plant') && (e.stats?.health ?? 0) > 0 && distance(enemy.position, e.position) <= ENEMY_ATTACK_RANGE);
    if (plant) {
      enemy.facing = headingTo(enemy.position, plant.position);
      this.combat.performAttack(enemy.id, plant.id, ENEMY_ATTACK_RANGE, this.hasLos);
      return true;
    }
    return false;
  }

  private pickApproachGoal(enemy: Entity, target: Entity): Vec2 | null {
    const minDist = enemy.radius + target.radius + 0.55;
    const desired = Math.min(ENEMY_ATTACK_RANGE - 0.5, minDist + 0.4);
    const angleToEnemy = Math.atan2(enemy.position.x - target.position.x, enemy.position.z - target.position.z);
    const offsets = [0, 0.55, -0.55, 1.1, -1.1, Math.PI * 0.5, -Math.PI * 0.5, Math.PI];
    for (const offset of offsets) {
      const a = angleToEnemy + offset;
      const goal = { x: target.position.x + Math.sin(a) * desired, z: target.position.z + Math.cos(a) * desired };
      if (!this.arena.isWalkable(goal.x, goal.z, enemy.radius)) continue;
      if (this.movement.findPath(enemy.position, goal, enemy.radius, enemy.id)) return goal;
    }
    return { x: target.position.x, z: target.position.z };
  }

  private finishEnemyTurn() {
    this.enemyTurn.phase = 'idle';
    this.statuses.tickOwner('enemy', this.entities);
    if (this.battleOutcome === 'ongoing') this.turns.endTurn();
  }

  private updateEnemyTurn(dt: number) {
    if (this.battleOutcome !== 'ongoing' || this.turns.current.side !== 'enemy') return;
    const enemy = this.enemy;
    if (!enemy?.stats || enemy.stats.health <= 0 || !enemy.motion) {
      this.checkOutcome();
      return;
    }
    const hero = this.hero;
    if (!hero.stats || hero.stats.health <= 0) {
      this.checkOutcome();
      return;
    }

    const state = this.enemyTurn;
    if (state.phase === 'thinking') {
      state.timer -= dt;
      if (state.timer > 0) return;

      if (this.enemyTryAttack(enemy)) {
        state.hasAttacked = true;
        state.phase = 'recovering';
        state.timer = ENEMY_RECOVER_ATTACK_SECONDS;
        return;
      }

      // Rooted enemy cannot move, but can still attack if target was in range above.
      if (this.statuses.has(enemy.id, 'rooted')) {
        enemy.facing = headingTo(enemy.position, hero.position);
        state.phase = 'recovering';
        state.timer = ENEMY_RECOVER_MOVE_SECONDS;
        return;
      }

      const goal = this.pickApproachGoal(enemy, hero);
      if (goal && this.movement.orderMove(enemy as Required<Entity>, goal) && enemy.motion.path.length > 0) {
        state.phase = 'moving';
      } else {
        state.phase = 'recovering';
        state.timer = ENEMY_RECOVER_MOVE_SECONDS;
      }
      return;
    }

    if (state.phase === 'moving') {
      const before = { ...enemy.position };
      this.movement.update(enemy as Required<Entity>, dt);
      state.moveLeft -= distance(before, enemy.position);

      if (!state.hasAttacked && this.enemyTryAttack(enemy)) {
        this.movement.stop(enemy as Required<Entity>);
        state.hasAttacked = true;
        state.phase = 'recovering';
        state.timer = ENEMY_RECOVER_ATTACK_SECONDS;
        return;
      }

      if (state.moveLeft <= 0 || !enemy.motion.moving || enemy.motion.path.length === 0) {
        this.movement.stop(enemy as Required<Entity>);
        enemy.facing = headingTo(enemy.position, hero.position);
        state.phase = 'recovering';
        state.timer = ENEMY_RECOVER_MOVE_SECONDS;
      }
      return;
    }

    if (state.phase === 'recovering') {
      state.timer -= dt;
      if (state.timer <= 0) this.finishEnemyTurn();
    }
  }

  /** Advances the simulation; returns true when the fog of war changed. */
  update(dt: number) {
    if (this.battleOutcome !== 'ongoing') return false;
    const hero = this.hero;
    if (this.movement.update(hero as Required<Entity>, dt)) this.events.emit('jumpLanded', { entityId: hero.id });
    this.updateEnemyTurn(dt);
    return this.revealAroundHero();
  }

  /* ----- player actions ----- */

  checkHeroAttack(targetId: string): AttackFailure | 'notYourTurn' | 'alreadyAttacked' | 'battleOver' | null {
    if (this.battleOutcome !== 'ongoing') return 'battleOver';
    if (this.turns.current.side !== 'player') return 'notYourTurn';
    if (this.heroAttacked) return 'alreadyAttacked';
    return this.combat.checkAttack(HERO_ID, targetId, HERO_ATTACK_RANGE, this.hasLos);
  }

  attackTarget(
    targetId: string,
  ): { ok: true; damage: DamageEvent } | { ok: false; reason: AttackFailure | 'notYourTurn' | 'alreadyAttacked' | 'battleOver' } {
    const blocked = this.checkHeroAttack(targetId);
    if (blocked) return { ok: false, reason: blocked };
    const target = this.entities.get(targetId)!;
    this.movement.stop(this.hero as Required<Entity>);
    this.hero.facing = headingTo(this.hero.position, target.position);
    const result = this.combat.performAttack(HERO_ID, targetId, HERO_ATTACK_RANGE, this.hasLos);
    if (result.ok) this.heroAttacked = true;
    return result;
  }

  endTurn() {
    if (this.battleOutcome !== 'ongoing' || this.turns.current.side !== 'player') return false;
    this.movement.stop(this.hero as Required<Entity>);
    this.runGuardianDefense();
    if (this.battleOutcome !== 'ongoing') return true;
    this.mechanic.onTurnEnd?.(this.heroContext());
    this.turns.endTurn();
    return true;
  }

  moveHero(target: Vec2) {
    if (this.battleOutcome !== 'ongoing' || this.turns.current.side !== 'player') return false;
    return this.movement.orderMove(this.hero as Required<Entity>, target);
  }

  steerHero(direction: Vec2 | null) {
    if (this.battleOutcome !== 'ongoing' || this.turns.current.side !== 'player') {
      this.movement.setDirection(this.hero as Required<Entity>, null);
      return;
    }
    this.movement.setDirection(this.hero as Required<Entity>, direction);
  }

  jumpHero() {
    if (this.battleOutcome !== 'ongoing' || this.turns.current.side !== 'player') return false;
    const jumped = this.movement.jump(this.hero as Required<Entity>);
    if (jumped) this.events.emit('jumpStarted', { entityId: HERO_ID });
    return jumped;
  }

  snapshot(): SessionSnapshot {
    const { position, facing, stats } = this.hero;
    const enemy = this.enemy;
    return {
      hero: { x: position.x, z: position.z, facing, health: stats?.health },
      ...(enemy?.stats ? { enemy: { x: enemy.position.x, z: enemy.position.z, facing: enemy.facing, health: enemy.stats.health } } : {}),
      round: this.turns.current.round,
      resources: Object.fromEntries(this.resources.list(HERO_ID).map((pool) => [pool.id, pool.current])),
      explored: this.fog.serialize(),
    };
  }
}
