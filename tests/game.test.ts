import { describe, expect, it } from 'vitest';
import { ArenaSystem } from '../src/game/arena/ArenaSystem';
import { FogOfWar } from '../src/game/arena/FogOfWar';
import { ENEMY_SPAWN, PLAYER_SPAWN } from '../src/game/arena/layout';
import { distance } from '../src/game/core/math';
import { GameSession, HERO_ID } from '../src/game/GameSession';
import { JUMP_DURATION } from '../src/game/movement/MovementSystem';
import { en } from '../src/i18n/locales/en';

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
