import { describe, expect, it } from 'vitest';
import { BoostInventory, chestLoot } from '../../boosts/inventory';
import type { TickInput } from '../../player/input';
import { BlockType } from '../../world/block_types';
import { VoxelStage } from '../../world/stage';
import { LevelSession, type LevelEvent } from '../level_session';
import { RunTracker } from '../run_tracker';
import { InvalidSeedError, nextSeed, parseSeed } from '../seeds';
import { RunStorage, type KeyValueStore } from '../storage';

const IDLE: TickInput = {
  move: 0,
  climb: 0,
  jumpPressed: false,
  jumpHeld: false,
  sprint: false,
  useFirstSlot: false,
  useSecondSlot: false,
};

/** A floor with the start at column 2 and one block at column 5. */
function session(type: BlockType, seed = 1): LevelSession {
  const stage = new VoxelStage(0, 24, 12, 2);
  for (let x = 0; x < stage.width; x += 1) stage.setVoxel(x, 0, 1, BlockType.SOLID);
  stage.setVoxel(2, 1, 1, BlockType.PORTAL_START);
  stage.addEntity(BlockType.PORTAL_START, 2, 1, 1);
  stage.setVoxel(5, 1, 1, type);
  return new LevelSession(seed, stage);
}

function walk(level: LevelSession, ticks: number): LevelEvent[] {
  return Array.from({ length: ticks }, () => level.tick({ ...IDLE, move: 1 })).flat();
}

/** First seed whose chest at (5, 1) holds the given item. */
function seedWith(loot: string): number {
  let seed = 0;
  while (chestLoot(seed, 5, 1) !== loot) seed += 1;
  return seed;
}

describe('boost inventory', () => {
  it('fills both slots, then leaves further boosts', () => {
    const boosts = new BoostInventory();
    expect(boosts.collect('speed')).toBe(true);
    expect(boosts.collect('jump')).toBe(true);
    expect(boosts.collect('speed')).toBe(false);
    expect(boosts.slots).toEqual(['speed', 'jump']);
  });

  it('keeps a charge while the same effect is running, and expires after five seconds', () => {
    const boosts = new BoostInventory();
    boosts.collect('speed');
    boosts.collect('speed');
    expect(boosts.activate(0)).toBe('speed');
    expect(boosts.activate(1)).toBeNull();
    expect(boosts.slots[1]).toBe('speed');
    expect(boosts.modifiers().speedMultiplier).toBe(1.75);
    for (let tick = 0; tick < 600; tick += 1) boosts.tick(1 / 120);
    expect(boosts.modifiers().speedMultiplier).toBe(1);
  });

  it('absorbs one hazard hit with the shield', () => {
    const boosts = new BoostInventory();
    boosts.collect('shield');
    expect(boosts.collect('shield')).toBe(false);
    expect(boosts.hitHazard()).toBe('absorbed');
    for (let tick = 0; tick < 359; tick += 1) boosts.tick(1 / 120);
    expect(boosts.hitHazard()).toBe('ignored');
    for (let tick = 0; tick < 2; tick += 1) boosts.tick(1 / 120);
    expect(boosts.invincibleSeconds).toBe(0);
    expect(boosts.hitHazard()).toBe('lethal');
  });

  it('gives the same loot for the same seed and offers all three kinds', () => {
    const loot = Array.from({ length: 60 }, (_, seed) => chestLoot(seed, 7, 9));
    expect(loot).toEqual(Array.from({ length: 60 }, (_, seed) => chestLoot(seed, 7, 9)));
    expect(new Set(loot)).toEqual(new Set(['speed', 'jump', 'shield']));
  });
});

describe('level session', () => {
  it('opens a chest once and restores it on reset', () => {
    const level = session(BlockType.CHEST, seedWith('speed'));
    expect(walk(level, 60)).toEqual([{ type: 'chest', loot: 'speed' }]);
    expect(level.boosts.slots[0]).toBe('speed');
    level.reset();
    expect(level.boosts.slots[0]).toBeNull();
    expect(level.world.blockAt(5, 1)).toBe(BlockType.CHEST);
  });

  it('kills on spikes without a shield', () => {
    expect(walk(session(BlockType.HAZARD_SPIKE), 60)).toContainEqual({ type: 'death' });
  });

  it('survives spikes once with a shield', () => {
    const level = session(BlockType.HAZARD_SPIKE);
    level.boosts.collect('shield');
    const events = walk(level, 90);
    expect(events).toContainEqual({ type: 'shieldBroken' });
    expect(events).not.toContainEqual({ type: 'death' });
  });

  it('launches from bounce pads', () => {
    const level = session(BlockType.BOUNCE_PAD);
    let highest = 0;
    for (let tick = 0; tick < 120; tick += 1) {
      level.tick({ ...IDLE, move: level.player.y > 1 || level.player.x > 5.4 ? 0 : 1 });
      highest = Math.max(highest, level.player.y);
    }
    expect(highest).toBeGreaterThan(8);
  });

  it('completes at the exit portal', () => {
    expect(walk(session(BlockType.PORTAL_EXIT), 60)).toContainEqual({ type: 'complete' });
  });
});

describe('run tracking', () => {
  it('waits for movement after every reset and new level', () => {
    const tracker = new RunTracker();
    tracker.startRun(5);
    for (const respawn of [() => tracker.resetLevel(), () => tracker.beginNextLevel(9)]) {
      tracker.start();
      tracker.tick();
      respawn();
      const run = tracker.runMilliseconds;
      tracker.tick();
      expect(tracker.levelMilliseconds).toBe(0);
      expect(tracker.runMilliseconds).toBe(run);
    }
  });

  it('times from the first input and keeps run time across level resets', () => {
    const tracker = new RunTracker();
    tracker.startRun(5);
    tracker.tick();
    expect(tracker.runMilliseconds).toBe(0);
    tracker.start();
    for (let i = 0; i < 120; i += 1) tracker.tick();
    tracker.pause();
    expect(tracker.completeLevel()).toEqual({ seed: 5, milliseconds: 1000, paused: true });
    tracker.resetLevel();
    expect(tracker.levelMilliseconds).toBe(0);
    expect(tracker.runMilliseconds).toBe(1000);
    expect(tracker.completeLevel().paused).toBe(false);
    tracker.beginNextLevel(9);
    expect(tracker).toMatchObject({ seed: 9, previousSeed: 5, level: 2, startSeed: 5 });
    tracker.startRun(5);
    expect(tracker).toMatchObject({ previousSeed: 9, level: 1, started: false });
  });

  it('switches back and forth between the current and previous seed', () => {
    const tracker = new RunTracker();
    tracker.startRun(1);
    tracker.start();
    tracker.tick();
    tracker.startRun(2);
    expect(tracker).toMatchObject({ seed: 2, previousSeed: 1 });
    tracker.startRun(1);
    expect(tracker).toMatchObject({ seed: 1, previousSeed: 2 });
    // A seed that was never played does not replace the previous one.
    tracker.startRun(3);
    expect(tracker).toMatchObject({ seed: 3, previousSeed: 2 });
  });

  it('validates entered seeds', () => {
    expect(parseSeed(' 4294967295 ')).toBe(4294967295);
    for (const text of ['', '-1', '1.5', '4294967296', 'abc', '1e3']) {
      expect(() => parseSeed(text)).toThrow(InvalidSeedError);
    }
  });

  it('derives repeatable next seeds', () => {
    const chain = [13327];
    for (let i = 0; i < 100; i += 1) chain.push(nextSeed(chain[i]!));
    expect(new Set(chain).size).toBe(101);
    expect(nextSeed(13327)).toBe(chain[1]);
  });
});

describe('storage', () => {
  const memory = (initial?: string): KeyValueStore => {
    let value = initial ?? null;
    return {
      getItem: () => value,
      setItem: (_, next) => {
        value = next;
      },
    };
  };

  it('persists saved seeds and keeps clean and paused bests apart', () => {
    const store = memory();
    const storage = new RunStorage(store);
    storage.saveSeed(1);
    storage.saveSeed(2);
    storage.saveSeed(1);
    storage.recordTime({ seed: 1, milliseconds: 900, paused: false });
    expect(storage.recordTime({ seed: 1, milliseconds: 950, paused: false }).isBest).toBe(false);
    storage.recordTime({ seed: 1, milliseconds: 500, paused: true });

    const reloaded = new RunStorage(store);
    expect(reloaded.savedSeeds).toEqual([1, 2]);
    expect(reloaded.bestTimes(1)).toEqual({ clean: 900, paused: 500 });
    reloaded.removeSeed(1);
    expect(reloaded.savedSeeds).toEqual([2]);
  });

  it('ranks clean times across seeds', () => {
    const storage = new RunStorage(memory());
    const record = (seed: number, milliseconds: number, paused = false) =>
      storage.recordTime({ seed, milliseconds, paused });
    expect(record(1, 900).isOverall).toBe(true);
    expect(record(2, 950)).toMatchObject({ isBest: true, isOverall: false });
    expect(record(3, 100, true).isOverall).toBe(false);
    expect(record(2, 800).isOverall).toBe(true);
    expect(storage.fastest(10)).toEqual([
      { seed: 2, milliseconds: 800 },
      { seed: 1, milliseconds: 900 },
    ]);
    expect(storage.fastest(1)).toHaveLength(1);
  });

  it('keeps saved seeds but not times from earlier versions', () => {
    const old = '{"saved":[5],"best":{"5":{"clean":10}}}';
    for (const version of ['speedtower:v3', 'speedtower:v2', 'speedtower:v1']) {
      const storage = new RunStorage({
        getItem: (key) => (key === version ? old : null),
        setItem: () => {},
      });
      expect(storage.savedSeeds).toEqual([5]);
      expect(storage.fastest(10)).toEqual([]);
      expect(storage.ghostEnabled).toBe(true);
    }
  });

  it('carries the ghost setting over from the previous version', () => {
    const storage = new RunStorage({
      getItem: (key) => (key === 'speedtower:v3' ? '{"saved":[],"ghost":false}' : null),
      setItem: () => {},
    });
    expect(storage.ghostEnabled).toBe(false);
  });

  it('remembers whether the ghost is shown', () => {
    const store = memory();
    new RunStorage(store).setGhostEnabled(false);
    expect(new RunStorage(store).ghostEnabled).toBe(false);
  });

  it('discards malformed data', () => {
    expect(new RunStorage(memory('not json')).savedSeeds).toEqual([]);
    const storage = new RunStorage(
      memory('{"saved":[3,-1,"4",null],"best":{"3":{"clean":"fast"},"4":7}}')
    );
    expect(storage.savedSeeds).toEqual([3]);
    expect(storage.bestTimes(3)).toEqual({});
  });

  it('keeps working when the browser refuses storage', () => {
    const blocked: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const storage = new RunStorage(blocked);
    expect(storage.saveSeed(8)).toBe(false);
    expect(storage.savedSeeds).toEqual([8]);
  });
});
