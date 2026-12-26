/** Composes the game systems for one chapter. No rendering, no storage. */
import { ArenaSystem } from './arena/ArenaSystem';
import { FogOfWar } from './arena/FogOfWar';
import { ENEMY_SPAWN, PLAYER_SPAWN, POSITION_MARKERS, type ObjectKind } from './arena/layout';
import { CardSystem } from './cards/CardSystem';
import { CombatSystem } from './combat/CombatSystem';
import { Emitter } from './core/events';
import { distance, type Vec2 } from './core/math';
import { getDifficulty, type DifficultyId } from './difficulty';
import { EntitySystem, type Entity } from './entities/EntitySystem';
import { createHeroRegistry, type HeroContext, type HeroId, type HeroMechanic, type HeroRegistry } from './heroes/HeroRegistry';
import { createMotion, MovementSystem } from './movement/MovementSystem';
import { ResourceSystem } from './resources/ResourceSystem';
import { TurnSystem, type TurnState } from './turns/TurnSystem';

export const HERO_ID = 'hero';
const ENEMY_TURN_SECONDS = 1.6;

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
  hero: { x: number; z: number; facing: number };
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
}

export interface SessionEvents {
  turn: TurnState;
  jumpStarted: { entityId: string };
  jumpLanded: { entityId: string };
}

const headingTo = (from: Vec2, to: Vec2) => Math.atan2(to.x - from.x, to.z - from.z);

export class GameSession {
  readonly arena: ArenaSystem;
  readonly entities = new EntitySystem();
  readonly resources = new ResourceSystem();
  readonly combat = new CombatSystem(this.entities);
  readonly cards = new CardSystem(this.resources);
  readonly turns: TurnSystem;
  readonly movement: MovementSystem;
  readonly fog = new FogOfWar();
  readonly events = new Emitter<SessionEvents>();
  private readonly mechanic: HeroMechanic;
  private enemyTurnLeft = 0;
  private lastReveal: Vec2 | null = null;

  constructor({ heroId = 'druid', difficulty, snapshot = null, registry, arena }: SessionOptions) {
    this.arena = arena ?? new ArenaSystem();
    const hero = (registry ?? createHeroRegistry()).get(heroId);
    this.mechanic = hero.createMechanic?.() ?? {};
    this.turns = new TurnSystem(snapshot?.round ?? 1);

    const creatureBlockers = () => this.entities.query({ kind: 'creature' });
    this.movement = new MovementSystem({
      isWalkable: (x, z, radius) =>
        this.arena.isWalkable(x, z, radius) &&
        creatureBlockers().every((c) => Math.hypot(c.position.x - x, c.position.z - z) >= c.radius + radius),
    });

    const start = snapshot?.hero ?? { ...PLAYER_SPAWN, facing: headingTo(PLAYER_SPAWN, ENEMY_SPAWN) };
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
      stats: { ...hero.stats, health: hero.stats.maxHealth },
      motion: createMotion(hero.stats.speed),
    });
    this.resources.register(HERO_ID, hero.resources);
    for (const [id, value] of Object.entries(snapshot?.resources ?? {})) this.resources.set(HERO_ID, id, value);

    const preset = getDifficulty(difficulty);
    const enemyHealth = Math.round(24 * preset.enemyHealth);
    this.entities.add({
      id: 'blight-warden',
      kind: 'creature',
      owner: 'enemy',
      type: 'blightWarden',
      position: { ...ENEMY_SPAWN },
      facing: headingTo(ENEMY_SPAWN, PLAYER_SPAWN),
      radius: 0.9,
      selectable: true,
      abilities: [],
      tags: ['test'],
      stats: {
        maxHealth: enemyHealth,
        health: enemyHealth,
        attack: Math.round(4 * preset.enemyAttack),
        armor: 1,
        speed: 4.5,
      },
    });
    this.addSpawnsAndMarkers();
    this.addArenaObjects();

    if (snapshot?.explored) this.fog.restore(snapshot.explored);
    this.revealAroundHero();

    this.turns.events.on('turnStarted', (turn) => {
      if (turn.side === 'player') {
        this.resources.startTurn(HERO_ID);
        this.mechanic.onTurnStart?.(this.heroContext());
      } else {
        this.enemyTurnLeft = ENEMY_TURN_SECONDS;
      }
      this.events.emit('turn', turn);
    });
  }

  get hero(): Entity {
    return this.entities.get(HERO_ID)!;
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

  private revealAroundHero() {
    const { position } = this.hero;
    if (this.lastReveal && distance(this.lastReveal, position) < 0.35) return false;
    this.fog.reveal(position.x, position.z);
    this.lastReveal = { ...position };
    return true;
  }

  /** Advances the simulation; returns true when the fog of war changed. */
  update(dt: number) {
    const hero = this.hero;
    if (this.movement.update(hero as Required<Entity>, dt)) this.events.emit('jumpLanded', { entityId: hero.id });
    if (this.enemyTurnLeft > 0) {
      this.enemyTurnLeft -= dt;
      // Task 01 has no enemy AI: the enemy simply passes.
      if (this.enemyTurnLeft <= 0) this.turns.endTurn();
    }
    return this.revealAroundHero();
  }

  endTurn() {
    if (this.turns.current.side !== 'player') return false;
    this.mechanic.onTurnEnd?.(this.heroContext());
    this.turns.endTurn();
    return true;
  }

  moveHero(target: Vec2) {
    return this.movement.orderMove(this.hero as Required<Entity>, target);
  }

  steerHero(direction: Vec2 | null) {
    this.movement.setDirection(this.hero as Required<Entity>, direction);
  }

  jumpHero() {
    const jumped = this.movement.jump(this.hero as Required<Entity>);
    if (jumped) this.events.emit('jumpStarted', { entityId: HERO_ID });
    return jumped;
  }

  snapshot(): SessionSnapshot {
    const { position, facing } = this.hero;
    return {
      hero: { x: position.x, z: position.z, facing },
      round: this.turns.current.round,
      resources: Object.fromEntries(this.resources.list(HERO_ID).map((pool) => [pool.id, pool.current])),
      explored: this.fog.serialize(),
    };
  }
}
