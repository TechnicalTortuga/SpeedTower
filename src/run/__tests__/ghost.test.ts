import { describe, expect, it } from 'vitest';
import {
  ghostPose,
  GhostRecorder,
  MAX_GHOST_TICKS,
  ticksAtHeight,
  type Ghost,
} from '../ghost';
import { GhostStorage, MAX_GHOSTS, type GhostStore } from '../ghost_storage';

/** Runs right for `ticks` steps, standing one block higher after every 40. */
function run(ticks: number): Ghost {
  const recorder = new GhostRecorder(2, 1);
  const position = (tick: number): [number, number] => [2 + tick / 16, 1 + Math.floor(tick / 40)];
  for (let tick = 1; tick <= ticks; tick += 1) recorder.record(...position(tick), true);
  return recorder.finish(...position(ticks))!;
}

function memory(): GhostStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

describe('ghost recording', () => {
  it('replays the recorded positions, including a final partial step', () => {
    const ghost = run(130);
    expect(ghost.ticks).toBe(130);
    expect(ghostPose(ghost, 0)).toEqual({ x: 2, y: 1, facing: 1 });
    expect(ghostPose(ghost, 64)).toEqual({ x: 6, y: 2, facing: 1 });
    expect(ghostPose(ghost, 66)!.x).toBeCloseTo(6.125);
    expect(ghostPose(ghost, 129)!.x).toBeCloseTo(2 + 129 / 16, 1);
    expect(ghostPose(ghost, 130)).toBeNull();
  });

  it('keeps facing the way it last moved while standing still', () => {
    const recorder = new GhostRecorder(5, 1);
    for (let tick = 1; tick <= 8; tick += 1) recorder.record(5 - tick / 8, 1, true);
    for (let tick = 0; tick < 12; tick += 1) recorder.record(4, 1, true);
    expect(ghostPose(recorder.finish(4, 1)!, 18)!.facing).toBe(-1);
  });

  it('times new heights only while standing', () => {
    const recorder = new GhostRecorder(2, 1);
    expect(recorder.record(2, 3, false)).toBe(false);
    expect(recorder.record(2, 2, true)).toBe(true);
    expect(recorder.record(2, 2.1, true)).toBe(false);
  });

  it('estimates when a height was reached', () => {
    const ghost = run(130);
    expect(ticksAtHeight(ghost, 1)).toBe(0);
    expect(ticksAtHeight(ghost, 3)).toBe(80);
    expect(ticksAtHeight(ghost, 3.5)).toBe(100);
    expect(ticksAtHeight(ghost, 20)).toBe(130);
  });

  it('records nothing for empty or over-long runs', () => {
    expect(new GhostRecorder(0, 1).finish(0, 1)).toBeNull();
    const recorder = new GhostRecorder(0, 1);
    for (let tick = 0; tick <= MAX_GHOST_TICKS; tick += 1) recorder.record(0, 1, true);
    expect(recorder.finish(0, 1)).toBeNull();
  });
});

describe('ghost storage', () => {
  it('keeps only the fastest run of a seed across reloads', () => {
    const store = memory();
    const ghosts = new GhostStorage(store);
    expect(ghosts.offer(7, run(200))).toBe(true);
    expect(ghosts.offer(7, run(240))).toBe(false);
    expect(ghosts.offer(7, run(130))).toBe(true);
    expect(new GhostStorage(store).load(7)).toEqual(run(130));
    expect(new GhostStorage(store).load(8)).toBeNull();
  });

  it('drops the ghosts set longest ago', () => {
    const store = memory();
    const ghosts = new GhostStorage(store);
    for (let seed = 0; seed <= MAX_GHOSTS; seed += 1) ghosts.offer(seed, run(8));
    expect(ghosts.load(0)).toBeNull();
    expect(ghosts.load(MAX_GHOSTS)).not.toBeNull();
    // The kept ghosts and their index.
    expect(store.values.size).toBe(MAX_GHOSTS + 1);
  });

  it('removes ghosts recorded before the movement changed', () => {
    const store = memory();
    store.setItem('speedtower:v3:ghosts', '[5]');
    store.setItem('speedtower:v3:ghost:5', '{}');
    expect(new GhostStorage(store).load(5)).toBeNull();
    expect(store.values.size).toBe(0);
  });

  it('ignores malformed data', () => {
    const store = memory();
    new GhostStorage(store).offer(3, run(40));
    const key = [...store.values.keys()].find((name) => name.endsWith(':3'))!;
    for (const text of [
      'not json',
      '{"ticks":40,"path":[1,2],"climb":[]}',
      '{"ticks":-1,"path":[],"climb":[]}',
      '{"ticks":4,"path":[0,0,"1",0],"climb":[]}',
      '{"ticks":4,"path":[0,0,1,0],"climb":[1]}',
    ]) {
      store.setItem(key, text);
      expect(new GhostStorage(store).load(3)).toBeNull();
    }
  });

  it('keeps ghosts for the session when the browser refuses storage', () => {
    const refuse = (): never => {
      throw new Error('blocked');
    };
    const ghosts = new GhostStorage({ getItem: refuse, setItem: refuse, removeItem: refuse });
    expect(ghosts.offer(1, run(40))).toBe(true);
    expect(ghosts.load(1)).toEqual(run(40));
  });
});
