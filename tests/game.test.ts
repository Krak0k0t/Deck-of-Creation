import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppController } from '../src/app/AppController';
import { ArenaSystem } from '../src/game/arena/ArenaSystem';
import { FogOfWar } from '../src/game/arena/FogOfWar';
import { ENEMY_SPAWN, PLAYER_SPAWN } from '../src/game/arena/layout';
import { distance, type Vec2 } from '../src/game/core/math';
import { ENEMY_ATTACK_RANGE, ENEMY_ID, GameSession, HERO_ATTACK_RANGE, HERO_ID } from '../src/game/GameSession';
import { JUMP_DURATION, MovementSystem } from '../src/game/movement/MovementSystem';
import { en } from '../src/i18n/locales/en';
import { GameScene } from '../src/render/GameScene';

const session = () => new GameSession({ difficulty: 'classic' });
const run = (game: GameSession, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) game.update(1 / 60);
};

describe('arena', () => {
  it('is deterministic for a seed', () => {
    expect(new ArenaSystem().objects).toEqual(new ArenaSystem().objects);
  });

  it('keeps both spawns walkable', () => {
    const arena = new ArenaSystem();
    expect(arena.isWalkable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 0.6)).toBe(true);
    expect(arena.isWalkable(ENEMY_SPAWN.x, ENEMY_SPAWN.z, 0.9)).toBe(true);
  });
});

describe('movement', () => {
  it('walks an ordered path to the target', () => {
    const game = session();
    const target = { x: PLAYER_SPAWN.x + 5, z: PLAYER_SPAWN.z - 5 };
    expect(game.moveHero(target)).toBe(true);
    const goal = game.hero.motion!.path.at(-1)!;
    run(game, 6);
    expect(distance(game.hero.position, goal)).toBeLessThan(0.1);
  });

  it('paths across the arena to the enemy camp', () => {
    const game = session();
    expect(game.moveHero({ x: ENEMY_SPAWN.x - 3, z: ENEMY_SPAWN.z + 3 })).toBe(true);
    const goal = game.hero.motion!.path.at(-1)!;
    run(game, 30);
    expect(distance(game.hero.position, goal)).toBeLessThan(0.6);
  });

  it('never walks through blocking objects', () => {
    const game = session();
    for (const object of game.arena.objects.filter((o) => o.blocksMovement).slice(0, 12)) {
      game.moveHero({ x: object.x, z: object.z });
      run(game, 8);
      expect(distance(game.hero.position, object)).toBeGreaterThanOrEqual(object.radius);
    }
  });

  it('jumps once and reports the landing', () => {
    const game = session();
    let landings = 0;
    game.events.on('jumpLanded', () => landings++);
    expect(game.jumpHero()).toBe(true);
    expect(game.jumpHero()).toBe(false);
    run(game, JUMP_DURATION + 0.1);
    expect(landings).toBe(1);
    expect(game.hero.motion!.jump).toBeNull();
  });
});

describe('turns and resources', () => {
  it('passes the enemy turn and starts the next round', () => {
    const game = session();
    expect(game.endTurn()).toBe(true);
    expect(game.turns.current.side).toBe('enemy');
    expect(game.endTurn()).toBe(false);
    run(game, 2);
    expect(game.turns.current).toEqual({ round: 2, side: 'player' });
  });

  it('refills turn resources at the start of the hero turn', () => {
    const game = session();
    const pool = game.resources.list(HERO_ID).find((p) => p.refillEachTurn)!;
    expect(game.resources.spend(HERO_ID, { [pool.id]: pool.current })).toBe(true);
    game.endTurn();
    run(game, 2);
    expect(game.resources.get(HERO_ID, pool.id)!.current).toBe(pool.max);
  });

  it('refuses to spend more than is available', () => {
    const game = session();
    const pool = game.resources.list(HERO_ID)[0]!;
    expect(game.resources.spend(HERO_ID, { [pool.id]: pool.max + 1 })).toBe(false);
  });
});

describe('fog of war and snapshots', () => {
  it('reveals around the hero and remembers explored ground', () => {
    const fog = new FogOfWar();
    fog.reveal(0, 0);
    expect(fog.isExplored(0, 0)).toBe(true);
    expect(fog.isExplored(40, 40)).toBe(false);
    const restored = new FogOfWar();
    restored.restore(fog.serialize());
    expect(restored.isExplored(0, 0)).toBe(true);
  });

  it('restores a session from its snapshot', () => {
    const game = session();
    game.moveHero({ x: PLAYER_SPAWN.x + 4, z: PLAYER_SPAWN.z - 4 });
    run(game, 3);
    game.endTurn();
    run(game, 2);
    const copy = new GameSession({ difficulty: 'classic', snapshot: game.snapshot() });
    expect(copy.hero.position).toEqual(game.hero.position);
    expect(copy.turns.current.round).toBe(2);
  });
});

describe('interface texts', () => {
  it('names and describes every selectable entity and resource', () => {
    const game = session();
    for (const entity of game.entities.all().filter((e) => e.selectable)) {
      expect(en, entity.type).toHaveProperty(entity.type);
      if (entity.id !== HERO_ID) expect(en, entity.type).toHaveProperty(`${entity.type}Desc`);
    }
    for (const pool of game.resources.list(HERO_ID)) {
      expect(en).toHaveProperty(pool.id);
      expect(en).toHaveProperty(`${pool.id}Hint`);
    }
  });
});

describe('difficulty', () => {
  it('scales enemy stats', () => {
    const health = (difficulty: 'story' | 'nightmare') =>
      new GameSession({ difficulty }).entities.get('blight-warden')!.stats!.maxHealth;
    expect(health('nightmare')).toBeGreaterThan(health('story'));
  });
});

function pathClearsCircle(from: Vec2, path: Vec2[], center: Vec2, minRadius: number) {
  let start = from;
  for (const point of path) {
    const length = Math.hypot(point.x - start.x, point.z - start.z);
    const steps = Math.max(1, Math.ceil(length / 0.15));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = start.x + (point.x - start.x) * t;
      const z = start.z + (point.z - start.z) * t;
      if (Math.hypot(x - center.x, z - center.z) < minRadius - 1e-3) return false;
    }
    start = point;
  }
  return true;
}

describe('dynamic creature occupancy cache', () => {
  it('blocks a creature cell, frees it when moved, and blocks the new cell', () => {
    const radius = 0.55;
    const creatureRadius = 1.0;
    let creaturePos: Vec2 = { x: 4, z: 0 };
    const movement = new MovementSystem({
      isWalkable: () => true,
      isBlockedDynamic: (x, z, r) => Math.hypot(x - creaturePos.x, z - creaturePos.z) < creatureRadius + r,
    });

    // Creature blocks its cell: destination is pushed outside its footprint.
    const blocked = movement.findPath({ x: 0, z: 0 }, { x: 4, z: 0 }, radius);
    expect(blocked).not.toBeNull();
    expect(distance(blocked!.at(-1)!, creaturePos)).toBeGreaterThanOrEqual(creatureRadius + radius);

    // Move creature away: previously queried cell must become reachable immediately.
    creaturePos = { x: 4, z: 6 };
    const freed = movement.findPath({ x: 0, z: 0 }, { x: 4, z: 0 }, radius);
    expect(freed).toEqual([{ x: 4, z: 0 }]);

    // New creature cell must now be blocked even though static cache marked it free.
    const movedBlocked = movement.findPath({ x: 0, z: 0 }, { x: 4, z: 6 }, radius);
    expect(movedBlocked).not.toBeNull();
    expect(distance(movedBlocked!.at(-1)!, creaturePos)).toBeGreaterThanOrEqual(creatureRadius + radius);
  });

  it('routes A* around occupied creature cells without cutting through them', () => {
    const radius = 0.55;
    const creatureRadius = 1.0;
    let creatureAlive = true;
    const creaturePos: Vec2 = { x: 4, z: 0 };
    const movement = new MovementSystem({
      isWalkable: () => true,
      isBlockedDynamic: (x, z, r) => creatureAlive && Math.hypot(x - creaturePos.x, z - creaturePos.z) < creatureRadius + r,
    });

    // Warm static cache while empty, then block the straight line.
    creatureAlive = false;
    expect(movement.findPath({ x: 0, z: 0 }, { x: 8, z: 0 }, radius)).toEqual([{ x: 8, z: 0 }]);

    creatureAlive = true;
    const detour = movement.findPath({ x: 0, z: 0 }, { x: 8, z: 0 }, radius);
    expect(detour).not.toBeNull();
    expect(detour!.length).toBeGreaterThan(1);
    expect(pathClearsCircle({ x: 0, z: 0 }, detour!, creaturePos, creatureRadius + radius)).toBe(true);
  });

  it('frees a cell in GameSession after creature moves, dies, or is removed', () => {
    const game = session();
    const from = { x: PLAYER_SPAWN.x, z: PLAYER_SPAWN.z };
    const blockingPos = { x: PLAYER_SPAWN.x + 2, z: PLAYER_SPAWN.z - 2 };
    const target = { x: PLAYER_SPAWN.x + 4, z: PLAYER_SPAWN.z - 4 };
    const heroRadius = game.hero.radius;
    const creature = game.entities.add({
      id: 'test-blocker',
      kind: 'creature',
      owner: 'enemy',
      type: 'blightWarden',
      position: { ...blockingPos },
      facing: 0,
      radius: 0.9,
      selectable: true,
      abilities: [],
      tags: ['test'],
      stats: { maxHealth: 10, health: 10, attack: 1, armor: 0, speed: 4 },
    });

    // While alive and in the way, path must detour around the creature.
    const blockedPath = game.movement.findPath(from, target, heroRadius);
    expect(blockedPath).not.toBeNull();
    expect(pathClearsCircle(from, blockedPath!, blockingPos, creature.radius + heroRadius)).toBe(true);

    // Moving the creature frees the old cell immediately.
    const movedPos = { x: PLAYER_SPAWN.x + 8, z: PLAYER_SPAWN.z - 2 };
    creature.position = { ...movedPos };
    expect(game.movement.findPath(from, blockingPos, heroRadius)).toEqual([blockingPos]);
    expect(game.movement.findPath(from, target, heroRadius)).toEqual([target]);

    // Move back, then kill via CombatSystem: dead creature must stop blocking even before removal.
    creature.position = { ...blockingPos };
    expect(pathClearsCircle(from, game.movement.findPath(from, target, heroRadius)!, blockingPos, creature.radius + heroRadius)).toBe(true);
    const damage = game.combat.dealDamage(HERO_ID, creature.id, 99);
    expect(damage?.killed).toBe(true);
    expect(game.movement.findPath(from, blockingPos, heroRadius)).toEqual([blockingPos]);
    expect(game.movement.findPath(from, target, heroRadius)).toEqual([target]);

    // Removing another creature without stats also frees its cell immediately.
    const propCreature = game.entities.add({
      id: 'test-blocker-2',
      kind: 'creature',
      owner: 'enemy',
      type: 'blightWarden',
      position: { ...blockingPos },
      facing: 0,
      radius: 0.9,
      selectable: true,
      abilities: [],
      tags: ['test'],
    });
    expect(distance(game.movement.findPath(from, blockingPos, heroRadius)!.at(-1)!, blockingPos)).toBeGreaterThanOrEqual(
      propCreature.radius + heroRadius,
    );
    game.entities.remove(propCreature.id);
    expect(game.movement.findPath(from, blockingPos, heroRadius)).toEqual([blockingPos]);
  });
});

describe('shared ArenaSystem instance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes the same ArenaSystem reference to GameScene and every GameSession', async () => {
    const noop = () => {};
    vi.stubGlobal('document', {
      documentElement: { lang: 'en', dir: 'ltr' },
      fullscreenEnabled: false,
      hidden: false,
      addEventListener: noop,
      removeEventListener: noop,
    });
    vi.stubGlobal('window', {
      innerWidth: 1280,
      innerHeight: 720,
      matchMedia: () => ({ matches: false }),
      addEventListener: noop,
      removeEventListener: noop,
      setInterval: () => 1,
      clearInterval: noop,
      setTimeout: (fn: () => void) => setTimeout(fn, 0),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    });
    vi.stubGlobal('location', { hash: '' });
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } });

    const seenSessions: GameSession[] = [];
    let sceneArena: ArenaSystem | null = null;
    const createScene = vi.fn(async (_container, _profile, _bindings, _events, _progress, arena?: ArenaSystem) => {
      sceneArena = arena ?? null;
      return {
        arena: arena!,
        selectedId: HERO_ID,
        setSession(s: GameSession) {
          seenSessions.push(s);
        },
        setMirrored: noop,
        setMode: noop,
        setPaused: noop,
        select: noop,
        announce: noop,
        dispose: noop,
      } as unknown as GameScene;
    });

    const app = new AppController({ createScene });
    await app.mount({} as HTMLElement);
    app.startChapter('1_1');
    app.openMenu();
    app.setDifficulty('veteran');

    expect(createScene).toHaveBeenCalledTimes(1);
    expect(sceneArena).toBeInstanceOf(ArenaSystem);
    expect(seenSessions.length).toBeGreaterThanOrEqual(4);
    for (const s of seenSessions) {
      expect(s.arena).toBe(sceneArena);
    }

    app.dispose();
  });

  it('rejects attaching a GameSession with a different ArenaSystem to GameScene', () => {
    const fakeScene = { arena: new ArenaSystem() };
    const otherSession = new GameSession({ difficulty: 'classic', arena: new ArenaSystem() });
    expect(() => GameScene.prototype.setSession.call(fakeScene, otherSession)).toThrow(
      'GameSession and GameScene must share the same ArenaSystem instance',
    );
  });
});

describe('combat loop', () => {
  it('deals damage with armor mitigation and blocks attacks out of range or through obstacles', () => {
    const game = session();
    const enemy = game.enemy!;

    // Default spawn positions are far apart: attack must be rejected as outOfRange.
    expect(game.attackTarget(ENEMY_ID)).toEqual({ ok: false, reason: 'outOfRange' });

    // Place enemy within attack range along an unobstructed segment.
    enemy.position = { x: game.hero.position.x + HERO_ATTACK_RANGE - 0.8, z: game.hero.position.z };
    const initialHp = enemy.stats!.health;
    const expectedDamage = game.hero.stats!.attack - enemy.stats!.armor;
    const attack = game.attackTarget(ENEMY_ID);
    expect(attack.ok).toBe(true);
    if (attack.ok) {
      expect(attack.damage.amount).toBe(expectedDamage);
      expect(attack.damage.absorbed).toBe(enemy.stats!.armor);
      expect(enemy.stats!.health).toBe(initialHp - expectedDamage);
    }

    // Cannot attack twice on the same player turn.
    expect(game.attackTarget(ENEMY_ID)).toEqual({ ok: false, reason: 'alreadyAttacked' });

    // Line-of-sight blocks attacking through the mossy boulder even when within distance.
    const boulder = game.arena.objects.find((o) => o.kind === 'boulder')!;
    const offset = boulder.radius + 0.6;
    game.hero.position = { x: boulder.x - offset, z: boulder.z };
    enemy.position = { x: boulder.x + offset, z: boulder.z };
    expect(distance(game.hero.position, enemy.position)).toBeLessThan(HERO_ATTACK_RANGE + 1.5);
    expect(game.arena.hasLineOfSight(game.hero.position, enemy.position)).toBe(false);
    expect(game.combat.checkAttack(HERO_ID, ENEMY_ID, 10, (a, b) => game.arena.hasLineOfSight(a, b))).toBe('lineBlocked');
  });

  it('transitions turns cleanly and resets player attack each round', () => {
    const game = session();
    const enemy = game.enemy!;
    enemy.position = { x: game.hero.position.x + 2.8, z: game.hero.position.z };

    expect(game.turns.current).toEqual({ round: 1, side: 'player' });
    expect(game.canHeroAttack).toBe(true);
    expect(game.attackTarget(ENEMY_ID).ok).toBe(true);
    expect(game.canHeroAttack).toBe(false);

    expect(game.endTurn()).toBe(true);
    expect(game.turns.current).toEqual({ round: 1, side: 'enemy' });
    expect(game.attackTarget(ENEMY_ID)).toEqual({ ok: false, reason: 'notYourTurn' });
    expect(game.moveHero({ x: game.hero.position.x + 2, z: game.hero.position.z })).toBe(false);

    run(game, 2);
    expect(game.turns.current).toEqual({ round: 2, side: 'player' });
    expect(game.canHeroAttack).toBe(true);
  });

  it('moves enemy AI toward the hero without clipping obstacles or occupied cells', () => {
    const game = session();
    const enemy = game.enemy!;
    const startDist = distance(enemy.position, game.hero.position);
    const heroHp = game.hero.stats!.health;

    expect(game.endTurn()).toBe(true);
    run(game, 2);

    expect(distance(enemy.position, game.hero.position)).toBeLessThan(startDist - 1.5);
    expect(game.hero.stats!.health).toBe(heroHp);
    expect(game.arena.isWalkable(enemy.position.x, enemy.position.z, enemy.radius)).toBe(true);
    expect(distance(enemy.position, game.hero.position)).toBeGreaterThanOrEqual(enemy.radius + game.hero.radius - 0.05);
    expect(game.turns.current).toEqual({ round: 2, side: 'player' });
  });

  it('makes enemy AI attack when the hero is in range', () => {
    const game = session();
    const enemy = game.enemy!;
    enemy.position = { x: game.hero.position.x + ENEMY_ATTACK_RANGE - 0.6, z: game.hero.position.z };
    const startHp = game.hero.stats!.health;
    const expectedDamage = enemy.stats!.attack - game.hero.stats!.armor;

    expect(game.endTurn()).toBe(true);
    run(game, 2);

    expect(game.hero.stats!.health).toBe(startHp - expectedDamage);
    expect(game.turns.current).toEqual({ round: 2, side: 'player' });
  });

  it('handles creature death, victory outcome, and locks all further actions', () => {
    const game = session();
    const enemy = game.enemy!;
    const outcomes: string[] = [];
    game.events.on('outcome', (o) => outcomes.push(o));
    enemy.position = { x: game.hero.position.x + 2.6, z: game.hero.position.z };
    enemy.stats!.health = 1;

    const hit = game.attackTarget(ENEMY_ID);
    expect(hit.ok).toBe(true);
    if (hit.ok) expect(hit.damage.killed).toBe(true);
    expect(enemy.stats!.health).toBe(0);
    expect(game.outcome).toBe('victory');
    expect(outcomes).toEqual(['victory']);

    const roundAtEnd = game.turns.current.round;
    const heroPos = { ...game.hero.position };
    expect(game.endTurn()).toBe(false);
    expect(game.attackTarget(ENEMY_ID)).toEqual({ ok: false, reason: 'battleOver' });
    expect(game.moveHero({ x: heroPos.x + 4, z: heroPos.z })).toBe(false);
    expect(game.jumpHero()).toBe(false);
    run(game, 3);
    expect(game.turns.current.round).toBe(roundAtEnd);
    expect(game.hero.position).toEqual(heroPos);
  });

  it('handles hero death, defeat outcome, and stops enemy AI after battle ends', () => {
    const game = session();
    const enemy = game.enemy!;
    const outcomes: string[] = [];
    game.events.on('outcome', (o) => outcomes.push(o));
    enemy.position = { x: game.hero.position.x + 2.4, z: game.hero.position.z };
    game.hero.stats!.health = 2;

    expect(game.endTurn()).toBe(true);
    run(game, 2);

    expect(game.hero.stats!.health).toBe(0);
    expect(game.outcome).toBe('defeat');
    expect(outcomes).toEqual(['defeat']);

    const frozenRound = game.turns.current;
    const frozenEnemyPos = { ...enemy.position };
    expect(game.endTurn()).toBe(false);
    expect(game.attackTarget(ENEMY_ID)).toEqual({ ok: false, reason: 'battleOver' });
    expect(game.moveHero({ x: game.hero.position.x + 3, z: game.hero.position.z })).toBe(false);
    run(game, 3);
    expect(game.turns.current).toEqual(frozenRound);
    expect(enemy.position).toEqual(frozenEnemyPos);
  });

  it('prevents dead enemy AI from acting even if killed mid-turn', () => {
    const game = session();
    const enemy = game.enemy!;
    enemy.position = { x: game.hero.position.x + 2.4, z: game.hero.position.z };
    const startHeroHp = game.hero.stats!.health;

    expect(game.endTurn()).toBe(true);
    const kill = game.combat.dealDamage(HERO_ID, ENEMY_ID, 999);
    expect(kill?.killed).toBe(true);
    expect(game.outcome).toBe('victory');
    run(game, 3);
    expect(game.hero.stats!.health).toBe(startHeroHp);
    expect(game.turns.current).toEqual({ round: 1, side: 'enemy' });
  });
});

describe('Druid card system (Task 06)', () => {
  type MutableCards = {
    drawPileList: ReturnType<GameSession['cards']['draw']>;
    handList: ReturnType<GameSession['cards']['draw']>;
    discardPileList: ReturnType<GameSession['cards']['draw']>;
  };
  const zones = (game: GameSession) => game.cards as unknown as MutableCards;

  const sessionWithCardOrder = (firstCardIds: string[]) => {
    const game = new GameSession({ difficulty: 'classic', deckSeed: 42 });
    const z = zones(game);
    const usedIds = new Set<string>();
    const ensureCard = (id: string) => {
      const found = z.handList.find((c) => c.definition.id === id && !usedIds.has(c.instanceId));
      if (found) {
        usedIds.add(found.instanceId);
        return found;
      }
      const fromDrawIdx = z.drawPileList.findIndex((c) => c.definition.id === id && !usedIds.has(c.instanceId));
      if (fromDrawIdx !== -1) {
        const card = z.drawPileList.splice(fromDrawIdx, 1)[0]!;
        z.handList.push(card);
        usedIds.add(card.instanceId);
        return card;
      }
      throw new Error(`Card ${id} missing from deck`);
    };
    const picked = firstCardIds.map(ensureCard);
    return { game, picked };
  };

  const findFreePoint = (game: GameSession, origin: Vec2, dist: number, radius = 0.7): Vec2 => {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const pt = { x: origin.x + Math.sin(a) * dist, z: origin.z + Math.cos(a) * dist };
      if (game.arena.isWalkable(pt.x, pt.z, radius) && game.arena.hasLineOfSight(origin, pt)) {
        return pt;
      }
    }
    throw new Error('Could not find free point near origin');
  };

  it('initializes 10-card deck, draws 5, draws 2 per turn, caps hand at 7, and reshuffles discard', () => {
    const game = new GameSession({ difficulty: 'classic', deckSeed: 7 });
    expect(game.cards.hand.length).toBe(5);
    expect(game.cards.drawPile.length).toBe(5);
    expect(game.cards.discardPile.length).toBe(0);
    expect(game.cards.exilePile.length).toBe(0);

    // Every instance in hand + draw has a unique instanceId, and duplicates exist across the 10-card deck.
    const all = [...game.cards.hand, ...game.cards.drawPile];
    expect(all.length).toBe(10);
    expect(new Set(all.map((c) => c.instanceId)).size).toBe(10);
    const idCounts = new Map<string, number>();
    for (const c of all) idCounts.set(c.definition.id, (idCounts.get(c.definition.id) ?? 0) + 1);
    expect(idCounts.size).toBe(5);
    for (const count of idCounts.values()) expect(count).toBe(2);

    // Next player turn draws 2 -> max hand size 7.
    expect(game.endTurn()).toBe(true);
    run(game, 2);
    expect(game.cards.hand.length).toBe(7);
    expect(game.cards.drawPile.length).toBe(3);

    // Following player turn stays capped at 7.
    expect(game.endTurn()).toBe(true);
    run(game, 2);
    expect(game.cards.hand.length).toBe(7);
    expect(game.cards.drawPile.length).toBe(3);

    // Discard reshuffles cleanly when draw pile empties.
    const z = zones(game);
    z.discardPileList.push(z.handList.pop()!, z.handList.pop()!, z.handList.pop()!);
    z.drawPileList.length = 0;
    const drawn = game.cards.draw(2);
    expect(drawn.length).toBe(2);
    expect(game.cards.discardPile.length).toBe(0);
    expect(game.cards.drawPile.length).toBe(1);
  });

  it('enforces Energy cost, prevents spending on invalid targets, and blocks double-play', () => {
    const { game, picked } = sessionWithCardOrder(['entangling-roots']);
    const card = picked[0]!;
    const energy = () => game.resources.get(HERO_ID, 'energy')!.current;
    const startEnergy = energy();

    // Out of range enemy must fail without spending energy or discarding card.
    const fail = game.playCard(card.instanceId, { targetId: ENEMY_ID });
    expect(fail).toEqual({ ok: false, reason: 'outOfRange' });
    expect(energy()).toBe(startEnergy);
    expect(game.cards.findInHand(card.instanceId)).toBeDefined();

    // Move enemy into valid range so we verify energy check directly.
    const enemy = game.enemy!;
    enemy.position = findFreePoint(game, game.hero.position, 4.5, enemy.radius);

    // Insufficient energy must fail without discarding card.
    game.resources.set(HERO_ID, 'energy', 1);
    expect(game.playCard(card.instanceId, { targetId: ENEMY_ID })).toEqual({ ok: false, reason: 'noEnergy' });
    expect(energy()).toBe(1);

    // Valid target spends energy once and removes card; replaying same instance fails.
    game.resources.set(HERO_ID, 'energy', 3);
    const ok = game.playCard(card.instanceId, { targetId: ENEMY_ID });
    expect(ok.ok).toBe(true);
    expect(energy()).toBe(1);
    expect(game.cards.findInHand(card.instanceId)).toBeUndefined();
    expect(game.playCard(card.instanceId, { targetId: ENEMY_ID })).toEqual({ ok: false, reason: 'notInHand' });
    expect(energy()).toBe(1);
  });

  it('summons Root Guardian, enforces max 1, strikes nearby enemy on end turn, and intercepts attacks on Druid', () => {
    const { game, picked } = sessionWithCardOrder(['root-guardian', 'root-guardian']);
    const [first, second] = picked;
    const spot = findFreePoint(game, game.hero.position, 2.2, 0.7);

    // Cannot summon directly on top of the hero.
    expect(game.playCard(first!.instanceId, { targetPoint: { ...game.hero.position } })).toEqual({
      ok: false,
      reason: 'occupied',
    });

    // Summon valid Root Guardian.
    game.resources.set(HERO_ID, 'energy', 6);
    expect(game.playCard(first!.instanceId, { targetPoint: spot }).ok).toBe(true);
    const guardian = game.rootGuardian!;
    expect(guardian).toBeDefined();
    expect(guardian.stats).toMatchObject({ maxHealth: 14, health: 14, armor: 2, attack: 3, speed: 2 });

    // Second Root Guardian is blocked while first is alive.
    const otherSpot = findFreePoint(game, game.hero.position, 2.8, 0.7);
    expect(game.playCard(second!.instanceId, { targetPoint: otherSpot })).toEqual({
      ok: false,
      reason: 'alreadySummoned',
    });

    // Place enemy adjacent to Guardian and within attack range of Druid.
    const enemy = game.enemy!;
    enemy.position = { x: guardian.position.x + 1.8, z: guardian.position.z };
    const enemyHpBefore = enemy.stats!.health;
    const heroHpBefore = game.hero.stats!.health;
    let intercepted = false;
    game.events.on('intercepted', () => (intercepted = true));

    // On end turn: Guardian strikes enemy (3 atk - 1 armor = 2 dmg), and enemy's attack is intercepted by Guardian!
    expect(game.endTurn()).toBe(true);
    expect(enemy.stats!.health).toBe(enemyHpBefore - 2);
    run(game, 2);
    expect(intercepted).toBe(true);
    expect(game.hero.stats!.health).toBe(heroHpBefore);
    expect(guardian.stats!.health).toBeLessThan(14);
  });

  it('Entangling Roots deals armor-ignoring damage, roots enemy in place, allows in-range attack, and expires next enemy turn', () => {
    const { game, picked } = sessionWithCardOrder(['entangling-roots']);
    const card = picked[0]!;
    const enemy = game.enemy!;
    enemy.position = findFreePoint(game, game.hero.position, 5.2, enemy.radius);
    const startEnemyPos = { ...enemy.position };
    const startHp = enemy.stats!.health;

    expect(game.playCard(card.instanceId, { targetId: ENEMY_ID }).ok).toBe(true);
    // Ignores enemy armor (1): deals full 3 damage.
    expect(enemy.stats!.health).toBe(startHp - 3);
    expect(game.statuses.has(ENEMY_ID, 'rooted')).toBe(true);

    // Enemy turn while rooted: must NOT move closer, status expires after enemy turn finishes.
    expect(game.endTurn()).toBe(true);
    run(game, 2);
    expect(distance(enemy.position, startEnemyPos)).toBeLessThan(0.05);
    expect(game.statuses.has(ENEMY_ID, 'rooted')).toBe(false);
  });

  it('Seed of Life plants, rejects nearby duplicate, sprouts next turn, yields Essence afterward, and can be destroyed', () => {
    const { game, picked } = sessionWithCardOrder(['seed-of-life', 'seed-of-life']);
    const [seed1, seed2] = picked;
    const spot = findFreePoint(game, game.hero.position, 2.8, 0.5);
    const startEssence = game.resources.get(HERO_ID, 'essence')!.current;

    game.resources.set(HERO_ID, 'energy', 4);
    expect(game.playCard(seed1!.instanceId, { targetPoint: spot }).ok).toBe(true);
    const plant = game.entities.all().find((e) => e.tags.includes('plant'))!;
    expect(plant.type).toBe('lifeSeed');
    expect(plant.stats!.health).toBe(3);

    // Reject duplicate seed too close (<1.15m).
    expect(game.playCard(seed2!.instanceId, { targetPoint: { x: spot.x + 0.5, z: spot.z } })).toEqual({
      ok: false,
      reason: 'duplicateSeed',
    });

    // Next player turn: seed sprouts into lifeSprout (HP 4). Essence hasn't ticked yet.
    expect(game.endTurn()).toBe(true);
    run(game, 2);
    expect(plant.type).toBe('lifeSprout');
    expect(plant.stats!.health).toBe(4);
    expect(game.resources.get(HERO_ID, 'essence')!.current).toBe(startEssence);

    // Following player turn: lifeSprout yields +1 Essence!
    expect(game.endTurn()).toBe(true);
    run(game, 2);
    expect(game.resources.get(HERO_ID, 'essence')!.current).toBe(startEssence + 1);

    // Destroying the plant removes it cleanly from entities.
    const kill = game.combat.dealDamage(ENEMY_ID, plant.id, 10, true);
    expect(kill?.killed).toBe(true);
    expect(game.entities.get(plant.id)).toBeUndefined();
  });

  it('Spore Cloud hits enemies in 3m ignoring armor, weakens attacks, and spares allies', () => {
    const { game, picked } = sessionWithCardOrder(['spore-cloud']);
    const card = picked[0]!;
    const enemy = game.enemy!;
    enemy.position = findFreePoint(game, game.hero.position, 2.9, enemy.radius);
    const enemyHpBefore = enemy.stats!.health;
    const heroHpBefore = game.hero.stats!.health;

    // Place cloud centered halfway between hero & enemy (hero inside 3m too, must stay unharmed).
    const center = {
      x: (game.hero.position.x + enemy.position.x) / 2,
      z: (game.hero.position.z + enemy.position.z) / 2,
    };
    expect(game.playCard(card.instanceId, { targetPoint: center }).ok).toBe(true);
    expect(enemy.stats!.health).toBe(enemyHpBefore - 2);
    expect(game.hero.stats!.health).toBe(heroHpBefore);
    expect(game.statuses.has(ENEMY_ID, 'weakened')).toBe(true);

    // Weakened enemy deals attack - 1 damage (min 1) before armor mitigation.
    const normalDmg = enemy.stats!.attack - game.hero.stats!.armor;
    expect(game.endTurn()).toBe(true);
    run(game, 2);
    expect(game.hero.stats!.health).toBe(heroHpBefore - Math.max(0, normalDmg - 1));
    expect(game.statuses.has(ENEMY_ID, 'weakened')).toBe(false);
  });

  it('Breath of the Grove rejects full HP, heals 5 HP, and gains +1 bonus with a nearby plant', () => {
    const { game, picked } = sessionWithCardOrder(['breath-of-the-grove', 'breath-of-the-grove', 'seed-of-life']);
    const [heal1, heal2, seed] = picked;
    const stats = game.hero.stats!;

    // Blocked at full HP.
    expect(game.playCard(heal1!.instanceId)).toEqual({ ok: false, reason: 'fullHealth' });

    // Heals 5 HP (capped at maxHealth).
    stats.health = stats.maxHealth - 8;
    game.resources.set(HERO_ID, 'energy', 3);
    expect(game.playCard(heal1!.instanceId).ok).toBe(true);
    expect(stats.health).toBe(stats.maxHealth - 3);

    // With a living plant within 4m, heals up to 6 HP (capped at maxHealth).
    stats.health = stats.maxHealth - 7;
    game.resources.set(HERO_ID, 'energy', 3);
    const plantSpot = findFreePoint(game, game.hero.position, 2.2, 0.5);
    expect(game.playCard(seed!.instanceId, { targetPoint: plantSpot }).ok).toBe(true);
    expect(game.playCard(heal2!.instanceId).ok).toBe(true);
    expect(stats.health).toBe(stats.maxHealth - 1);
  });

  it('blocks cards during enemy turn and after victory/defeat, and keeps English text coverage complete', () => {
    const { game, picked } = sessionWithCardOrder(['breath-of-the-grove']);
    const card = picked[0]!;
    game.hero.stats!.health = 5;

    // Enemy turn blocks playing cards.
    expect(game.endTurn()).toBe(true);
    expect(game.playCard(card.instanceId)).toEqual({ ok: false, reason: 'notYourTurn' });

    // Battle over blocks playing cards.
    game.combat.dealDamage(HERO_ID, ENEMY_ID, 999);
    expect(game.outcome).toBe('victory');
    expect(game.playCard(card.instanceId)).toEqual({ ok: false, reason: 'battleOver' });

    for (const key of [
      'cardRootGuardian',
      'cardRootGuardianDesc',
      'cardEntanglingRoots',
      'cardEntanglingRootsDesc',
      'cardSeedOfLife',
      'cardSeedOfLifeDesc',
      'cardSporeCloud',
      'cardSporeCloudDesc',
      'cardBreathOfTheGrove',
      'cardBreathOfTheGroveDesc',
      'rootGuardian',
      'rootGuardianDesc',
      'lifeSeed',
      'lifeSeedDesc',
      'lifeSprout',
      'lifeSproutDesc',
    ]) {
      expect(en).toHaveProperty(key);
    }
  });
});

