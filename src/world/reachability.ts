/**
 * Grid-level reachability used by the generator and its tests.
 *
 * Limits sit just inside the player controller's movement (src/player/tuning.ts) without
 * sprint, wall jumps or boosts: a jump peaks about 3.1 blocks up and a bounce pad about
 * 7.5. Revisit them, and run the climbability test, when that tuning changes.
 */
import { BlockType, isClimbableBlock, isHazardBlock, isSolidBlock } from './block_types';
import type { VoxelStage } from './stage';

/** Gameplay slice of the voxel volume. */
const PLAY_DEPTH = 1;

export interface LaunchProfile {
  /** Highest landing, in rows above the takeoff cell. */
  maxRise: number;
  /** Rows above the takeoff cell swept by the player's head at the apex. */
  headroom: number;
  /** Longest horizontal travel, in columns, when landing at the maximum rise. */
  reachAtMaxRise: number;
  /** Longest horizontal travel, in columns, for any lower landing. */
  reach: number;
}

/** Baseline jump, held to its full height. */
export const JUMP: LaunchProfile = { maxRise: 3, headroom: 4, reachAtMaxRise: 4, reach: 5 };

/** Launch from a bounce pad. */
export const PAD_LAUNCH: LaunchProfile = { maxRise: 6, headroom: 8, reachAtMaxRise: 4, reach: 5 };

/** Deepest fall considered a deliberate move. */
const MAX_DROP = 6;

export interface Cell {
  x: number;
  y: number;
}

export interface RouteOptions {
  /** Allows bounce pads and crumbling platforms, which the mandatory route must not need. */
  allowShortcuts?: boolean;
}

export function canReach(rise: number, run: number, profile: LaunchProfile): boolean {
  if (rise > profile.maxRise || rise < -MAX_DROP) return false;
  const distance = Math.abs(run);
  if (distance === 0) return rise > 0;
  return distance <= (rise === profile.maxRise ? profile.reachAtMaxRise : profile.reach);
}

/**
 * Cells the player sweeps between a takeoff cell and a landing cell.
 * `to.x` is unwrapped (`from.x + run`) so travel direction survives the seam.
 */
export function jumpClearance(from: Cell, to: Cell, profile: LaunchProfile): Cell[] {
  const run = to.x - from.x;
  const distance = Math.abs(run);
  const top = from.y + profile.headroom;
  const cells: Cell[] = [];

  for (let step = 0; step <= distance; step += 1) {
    // Columns in between must be open from just above the takeoff, as a high arc
    // cannot clear a block there by much.
    let bottom = from.y + 1;
    if (distance === 0) bottom = Math.min(from.y, to.y);
    else if (step === 0) bottom = from.y;
    else if (step === distance) bottom = to.y;

    for (let y = bottom; y <= top; y += 1) {
      cells.push({ x: from.x + Math.sign(run) * step, y });
    }
  }

  return cells;
}

/**
 * Breadth-first search from the start portal. Returns the fewest moves (walk, climb or
 * jump) to each reachable cell, keyed by `x + width * y`.
 */
export function findReachableCells(
  stage: VoxelStage,
  options: RouteOptions = {}
): Map<number, number> {
  const allowShortcuts = options.allowShortcuts ?? false;
  const { width, height } = stage;
  const blockAt = (x: number, y: number): BlockType => stage.getVoxel(x, y, PLAY_DEPTH);

  const isPassable = (x: number, y: number): boolean => {
    if (y < 0 || y >= height) return false;
    const type = blockAt(x, y);
    if (type === BlockType.BOUNCE_PAD) return allowShortcuts;
    return !isSolidBlock(type) && !isHazardBlock(type);
  };
  const isSupport = (x: number, y: number): boolean => {
    const type = blockAt(x, y);
    if (type === BlockType.CRUMBLE_PLATFORM) return allowShortcuts;
    return isSolidBlock(type) || type === BlockType.ONE_WAY_PLATFORM;
  };
  const isStandable = (x: number, y: number): boolean =>
    isPassable(x, y) &&
    isPassable(x, y + 1) &&
    (isClimbableBlock(blockAt(x, y)) || isSupport(x, y - 1));

  const distances = new Map<number, number>();
  const queue: Cell[] = [];
  const visit = (x: number, y: number, moves: number): void => {
    const key = stage.wrapX(x) + width * y;
    if (distances.has(key)) return;
    distances.set(key, moves);
    queue.push({ x: stage.wrapX(x), y });
  };

  const start = stage.entities.find((entity) => entity.type === BlockType.PORTAL_START);
  if (!start) return distances;
  visit(start.x, start.y, 0);

  for (let head = 0; head < queue.length; head += 1) {
    const from = queue[head]!;
    const moves = (distances.get(from.x + width * from.y) ?? 0) + 1;
    const onLadder = isClimbableBlock(blockAt(from.x, from.y));

    for (const side of [-1, 1]) {
      if (isStandable(from.x + side, from.y)) visit(from.x + side, from.y, moves);
    }
    if (onLadder) {
      if (isClimbableBlock(blockAt(from.x, from.y + 1)) && isStandable(from.x, from.y + 1)) {
        visit(from.x, from.y + 1, moves);
      }
      if (isStandable(from.x, from.y - 1)) visit(from.x, from.y - 1, moves);
    }

    const profile = blockAt(from.x, from.y) === BlockType.BOUNCE_PAD ? PAD_LAUNCH : JUMP;
    for (let rise = -MAX_DROP; rise <= profile.maxRise; rise += 1) {
      for (let run = -profile.reach; run <= profile.reach; run += 1) {
        const to = { x: from.x + run, y: from.y + rise };
        if (!canReach(rise, run, profile) || !isStandable(to.x, to.y)) continue;
        if (jumpClearance(from, to, profile).every((cell) => isPassable(cell.x, cell.y))) {
          visit(to.x, to.y, moves);
        }
      }
    }
  }

  return distances;
}

/** Fewest moves from the start portal to the exit portal, or null when unreachable. */
export function movesToExit(stage: VoxelStage, options: RouteOptions = {}): number | null {
  const exit = stage.entities.find((entity) => entity.type === BlockType.PORTAL_EXIT);
  if (!exit) return null;
  return findReachableCells(stage, options).get(exit.x + stage.width * exit.y) ?? null;
}
