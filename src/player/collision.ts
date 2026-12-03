/**
 * Collision against the voxel grid. Positions are in block units: `x` is the player's
 * centre around the circumference (unwrapped) and `y` is the height of the feet.
 * Cell (cx, cy) covers [cx, cx + 1) x [cy, cy + 1).
 */
import { BlockType, isClimbableBlock, isSolidBlock } from '../world/block_types';
import type { VoxelStage } from '../world/stage';
import { MAX_RAMP_LIFT, PLAYER_HEIGHT, PLAYER_WIDTH } from './tuning';

/** Gameplay slice of the voxel volume. */
const PLAY_DEPTH = 1;
/** Seconds a crumbling platform holds after it is first stood on. */
const CRUMBLE_SECONDS = 0.3;
const EPSILON = 1e-6;
const HALF_WIDTH = PLAYER_WIDTH / 2;
/** Half width of the strip around the player's centre that can grip a ladder. */
const LADDER_GRIP = 0.25;

export interface Cell {
  cx: number;
  cy: number;
}

/** A generated stage plus the blocks that have been used up during this attempt. */
export class LevelWorld {
  private readonly removed = new Set<number>();
  private readonly crumbling = new Map<number, number>();

  constructor(readonly stage: VoxelStage) {}

  key(cx: number, cy: number): number {
    return this.stage.wrapX(cx) + this.stage.width * cy;
  }

  /** Block at a cell. Below the stage is solid so nothing can fall out of the tower. */
  blockAt(cx: number, cy: number): BlockType {
    if (cy < 0) return BlockType.SOLID;
    if (this.removed.has(this.key(cx, cy))) return BlockType.AIR;
    return this.stage.getVoxel(cx, cy, PLAY_DEPTH);
  }

  isRemoved(key: number): boolean {
    return this.removed.has(key);
  }

  /** Collapse progress for presentation; collision stays fixed until removal. */
  crumbleProgress(key: number): number | null {
    const remaining = this.crumbling.get(key);
    return remaining === undefined ? null : 1 - remaining / CRUMBLE_SECONDS;
  }

  remove(cx: number, cy: number): void {
    this.removed.add(this.key(cx, cy));
  }

  /** Starts the collapse timer of a crumbling platform. */
  stepOn(cell: Cell): void {
    if (this.blockAt(cell.cx, cell.cy) !== BlockType.CRUMBLE_PLATFORM) return;
    const key = this.key(cell.cx, cell.cy);
    if (!this.crumbling.has(key)) this.crumbling.set(key, CRUMBLE_SECONDS);
  }

  update(seconds: number): Cell[] {
    const collapsed: Cell[] = [];
    for (const [key, remaining] of this.crumbling) {
      if (remaining - seconds > EPSILON) {
        this.crumbling.set(key, remaining - seconds);
      } else {
        this.crumbling.delete(key);
        this.removed.add(key);
        collapsed.push({ cx: key % this.stage.width, cy: Math.floor(key / this.stage.width) });
      }
    }
    return collapsed;
  }

  /** Release transient cell state for evicted endless sections. */
  forgetBelow(y:number):void {
    const limit=y*this.stage.width;
    for(const key of this.removed)if(key<limit)this.removed.delete(key);
    for(const key of this.crumbling.keys())if(key<limit)this.crumbling.delete(key);
  }

  reset(): void {
    this.removed.clear();
    this.crumbling.clear();
  }
}

function isRamp(type: BlockType): boolean {
  return type === BlockType.RAMP_UP_RIGHT || type === BlockType.RAMP_UP_LEFT;
}

/** Stairs are drawn as full cubes; a grounded player steps straight up onto them. */
function isStairs(type: BlockType): boolean {
  return type === BlockType.STAIRS_RIGHT || type === BlockType.STAIRS_LEFT;
}

/** Cells overlapped by the open rectangle [x0, x1] x [y0, y1]. */
export function cellsIn(x0: number, x1: number, y0: number, y1: number): Cell[] {
  const cells: Cell[] = [];
  for (let cy = Math.floor(y0 + EPSILON); cy <= Math.floor(y1 - EPSILON); cy += 1) {
    for (let cx = Math.floor(x0 + EPSILON); cx <= Math.floor(x1 - EPSILON); cx += 1) {
      cells.push({ cx, cy });
    }
  }
  return cells;
}

function bodyCells(x: number, y: number): Cell[] {
  return cellsIn(x - HALF_WIDTH, x + HALF_WIDTH, y, y + PLAYER_HEIGHT);
}

/** Height of a ramp under the uphill edge of the player's footprint. */
function rampSurface(type: BlockType, cell: Cell, x: number): number {
  const clamp = (value: number): number => Math.min(1, Math.max(0, value));
  return type === BlockType.RAMP_UP_RIGHT
    ? cell.cy + clamp(x + HALF_WIDTH - cell.cx)
    : cell.cy + 1 - clamp(x - HALF_WIDTH - cell.cx);
}

/** True when the player's body at this position overlaps nothing solid. */
function fits(world: LevelWorld, x: number, y: number): boolean {
  return bodyCells(x, y).every((cell) => {
    const type = world.blockAt(cell.cx, cell.cy);
    if (isRamp(type)) return rampSurface(type, cell, x) <= y + EPSILON;
    return !isSolidBlock(type);
  });
}

export interface HorizontalMove {
  x: number;
  y: number;
  blocked: boolean;
}

/** Moves sideways by less than one block, following ramps and stairs when possible. */
export function moveHorizontal(
  world: LevelWorld,
  x: number,
  y: number,
  dx: number,
  grounded: boolean
): HorizontalMove {
  if (dx === 0) return { x, y, blocked: false };
  const targetX = x + dx;
  let targetY = y;

  for (const cell of bodyCells(targetX, y)) {
    const type = world.blockAt(cell.cx, cell.cy);
    if (!isSolidBlock(type)) continue;

    let lift: number;
    let canLift: boolean;
    if (isRamp(type)) {
      lift = rampSurface(type, cell, targetX);
      canLift = lift - y <= MAX_RAMP_LIFT;
    } else {
      lift = cell.cy + 1;
      canLift = grounded && isStairs(type) && lift - y <= 1 + EPSILON;
    }
    if (lift <= targetY + EPSILON) continue;
    if (canLift && fits(world, targetX, lift)) {
      targetY = lift;
      continue;
    }

    const stopped =
      dx > 0 ? Math.max(x, cell.cx - HALF_WIDTH) : Math.min(x, cell.cx + 1 + HALF_WIDTH);
    return { x: stopped, y: targetY, blocked: true };
  }

  return { x: targetX, y: targetY, blocked: false };
}

export interface Support {
  y: number;
  cells: Cell[];
}

/** Highest surface the feet meet while descending from `fromY` to `toY`. */
export function supportBelow(
  world: LevelWorld,
  x: number,
  fromY: number,
  toY: number,
  includeOneWay: boolean
): Support | null {
  let support: Support | null = null;
  const columns = cellsIn(x - HALF_WIDTH, x + HALF_WIDTH, 0, 1);

  for (let cy = Math.floor(toY) - 1; cy <= Math.floor(fromY + MAX_RAMP_LIFT); cy += 1) {
    for (const { cx } of columns) {
      const cell = { cx, cy };
      const type = world.blockAt(cx, cy);
      let surface: number;
      let ceiling = fromY + EPSILON;

      if (isRamp(type)) {
        surface = rampSurface(type, cell, x);
        ceiling = fromY + MAX_RAMP_LIFT;
      } else if (isSolidBlock(type) || (includeOneWay && type === BlockType.ONE_WAY_PLATFORM)) {
        surface = cy + 1;
      } else {
        continue;
      }
      if (surface < toY - EPSILON || surface > ceiling) continue;

      if (!support || surface > support.y + EPSILON) support = { y: surface, cells: [cell] };
      else if (surface > support.y - EPSILON) support.cells.push(cell);
    }
  }

  return support;
}

/** Feet height after rising from `fromY` toward `toY`, stopping under any ceiling. */
export function ceilingLimit(
  world: LevelWorld,
  x: number,
  fromY: number,
  toY: number
): number {
  const head = fromY + PLAYER_HEIGHT;
  const swept = cellsIn(x - HALF_WIDTH, x + HALF_WIDTH, head, toY + PLAYER_HEIGHT);
  for (const cell of swept) {
    if (cell.cy < head - EPSILON) continue;
    if (isSolidBlock(world.blockAt(cell.cx, cell.cy))) return cell.cy - PLAYER_HEIGHT;
  }
  return toY;
}

/** True when a wall is beside the player, no further than `reach` from that side. */
export function hasWallBeside(
  world: LevelWorld,
  x: number,
  y: number,
  side: -1 | 1,
  reach: number
): boolean {
  const edge = x + side * (HALF_WIDTH + reach);
  return cellsIn(
    Math.min(edge, x),
    Math.max(edge, x),
    y + 0.2,
    y + PLAYER_HEIGHT - 0.2
  ).some((cell) => {
    const type = world.blockAt(cell.cx, cell.cy);
    return isSolidBlock(type) && !isRamp(type);
  });
}

/** Column of a ladder the player can grip, including one directly under the feet. */
export function ladderColumn(world: LevelWorld, x: number, y: number): number | null {
  const cells = cellsIn(x - LADDER_GRIP, x + LADDER_GRIP, y - 0.01, y + PLAYER_HEIGHT - 0.01);
  const ladder = cells.find((cell) => isClimbableBlock(world.blockAt(cell.cx, cell.cy)));
  return ladder ? ladder.cx : null;
}

export function hasLadderUnderFeet(world: LevelWorld, x: number, y: number): boolean {
  return isClimbableBlock(world.blockAt(Math.floor(x), Math.floor(y - 0.01)));
}
