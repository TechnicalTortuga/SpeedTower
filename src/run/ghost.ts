/**
 * A recorded level run that can be replayed beside the player. Time is counted in
 * simulation steps from the first movement, matching the level clock.
 */
import { TICK_SECONDS } from '../player/tuning';

/** Steps between recorded positions: 30 per second. */
export const GHOST_SAMPLE_TICKS = 4;
/** Longer runs are not recorded, which bounds the space a ghost takes. */
export const MAX_GHOST_TICKS = Math.round(300 / TICK_SECONDS);
/** Stored units per block. */
const UNITS = 32;
/** Rise above the previous highest stand that counts as new height, in blocks. */
const MIN_CLIMB = 0.25;

export interface Ghost {
  /** Duration in simulation steps. */
  readonly ticks: number;
  /** x, y pairs in stored units: the spawn, every sampled step and the final step. */
  readonly path: readonly number[];
  /** Step, height pairs: each time the runner stood higher than ever before. */
  readonly climb: readonly number[];
}

export interface GhostPose {
  x: number;
  y: number;
  facing: -1 | 1;
}

export const stepsToMilliseconds = (ticks: number): number =>
  Math.round(ticks * TICK_SECONDS * 1000);

const toUnits = (blocks: number): number => Math.round(blocks * UNITS);

export class GhostRecorder {
  private readonly path: number[];
  private readonly climb: number[] = [];
  private highest: number;
  private elapsed = 0;

  constructor(x: number, y: number) {
    this.path = [toUnits(x), toUnits(y)];
    this.highest = y;
  }

  get ticks(): number {
    return this.elapsed;
  }

  /** Call after every timed step. True when the runner now stands higher than before. */
  record(x: number, y: number, standing: boolean): boolean {
    this.elapsed += 1;
    const climbed = standing && y >= this.highest + MIN_CLIMB;
    if (climbed) this.highest = y;
    if (this.elapsed <= MAX_GHOST_TICKS) {
      if (climbed) this.climb.push(this.elapsed, toUnits(y));
      if (this.elapsed % GHOST_SAMPLE_TICKS === 0) this.path.push(toUnits(x), toUnits(y));
    }
    return climbed;
  }

  /** The run ending at the given position, or null when it is empty or too long. */
  finish(x: number, y: number): Ghost | null {
    if (this.elapsed === 0 || this.elapsed > MAX_GHOST_TICKS) return null;
    const path = [...this.path];
    if (this.elapsed % GHOST_SAMPLE_TICKS !== 0) path.push(toUnits(x), toUnits(y));
    return { ticks: this.elapsed, path, climb: [...this.climb] };
  }
}

/** Where the ghost is after `tick` steps, which may be fractional; null once finished. */
export function ghostPose(ghost: Ghost, tick: number): GhostPose | null {
  if (tick >= ghost.ticks) return null;
  const time = Math.max(0, tick);
  const index = Math.floor(time / GHOST_SAMPLE_TICKS);
  const startTick = index * GHOST_SAMPLE_TICKS;
  const endTick = Math.min(startTick + GHOST_SAMPLE_TICKS, ghost.ticks);
  const share = (time - startTick) / (endTick - startTick);
  const between = (offset: number): number => {
    const from = ghost.path[2 * index + offset]!;
    const to = ghost.path[2 * index + 2 + offset]!;
    return (from + (to - from) * share) / UNITS;
  };

  // The ghost faces the way it last moved sideways.
  let facing: -1 | 1 = 1;
  for (let sample = index; sample >= 0; sample -= 1) {
    const moved = ghost.path[2 * sample + 2]! - ghost.path[2 * sample]!;
    if (moved === 0) continue;
    facing = moved > 0 ? 1 : -1;
    break;
  }
  return { x: between(0), y: between(1), facing };
}

/** The step at which the ghost got to a height, estimated between the places it stood. */
export function ticksAtHeight(ghost: Ghost, height: number): number {
  const goal = toUnits(height);
  let tick = 0;
  let reached = ghost.path[1]!;
  for (let i = 0; i < ghost.climb.length; i += 2) {
    const nextTick = ghost.climb[i]!;
    const nextHeight = ghost.climb[i + 1]!;
    if (nextHeight >= goal) {
      if (nextHeight <= reached) return nextTick;
      const share = Math.max(0, (goal - reached) / (nextHeight - reached));
      return tick + (nextTick - tick) * share;
    }
    tick = nextTick;
    reached = nextHeight;
  }
  return ghost.ticks;
}
