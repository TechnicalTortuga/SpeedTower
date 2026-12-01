import { placeTorches } from './torches';
import { BlockType, WORLD_CONSTANTS } from './block_types';
import { VoxelStage } from './stage';
import { PRNG } from './prng';
import { type MicroTemplate } from './templates';
import {
  JUMP,
  PAD_LAUNCH,
  canReach,
  jumpClearance,
  movesToExit,
  type Cell,
  type LaunchProfile,
} from './reachability';

export interface LevelGenerationConfig {
  width?: number;
  height?: number;
  depth?: number;
}

/** Raised when a stage cannot be generated from the requested configuration. */
export class StageGenerationError extends Error {
  override readonly name = 'StageGenerationError';
}

/**
 * Helper to stamp a micro-template into a chunk with automatic X wrapping.
 */
export function stampTemplate(
  chunk: VoxelStage,
  template: MicroTemplate,
  startX: number,
  startY: number,
  zDepth: number = 1
): void {
  for (let ty = 0; ty < template.height; ty++) {
    const row = template.grid[ty];
    if (!row) continue;
    for (let tx = 0; tx < template.width; tx++) {
      const block = row[tx] ?? BlockType.AIR;
      if (block !== BlockType.AIR) {
        chunk.setVoxel(startX + tx, startY + ty, zDepth, block);

        if (
          block === BlockType.CHEST ||
          block === BlockType.PORTAL_START ||
          block === BlockType.PORTAL_EXIT
        ) {
          chunk.addEntity(block, startX + tx, startY + ty, zDepth);
        }
      }
    }
  }
}

const MIN_WIDTH = 24;
const MIN_HEIGHT = 12;
const MIN_DEPTH = 2;
const ATTEMPTS = 8;
/** Rows of climbing between wide rest ledges on the main route. */
const REST_INTERVAL = 18;
/** Rows climbed by a ladder on the main route. */
const MIN_LADDER_RISE = 6;
const MAX_LADDER_RISE = 10;
/** Empty window size that triggers a filler structure. */
const FILL_WIDTH = 8;
const FILL_HEIGHT = 5;
/** No finished tower keeps an empty area this large. */
const MAX_EMPTY_WIDTH = 10;
const MAX_EMPTY_HEIGHT = 6;
/** Longest side path, counting its springboard. */
const MAX_BRANCH_PLATFORMS = 7;

type Direction = 1 | -1;

interface Block extends Cell {
  type: BlockType;
}

/** A walkable surface. `x` is its first column along `dir`; `y` is the row a player stands in. */
interface Surface {
  x: number;
  y: number;
  dir: Direction;
  length: number;
  /** Cell the next move leaves from. */
  takeoff: Cell;
}

interface PlatformPlan {
  rise: number;
  gap: number;
  length: number;
  dir: Direction;
  type: BlockType;
  /** Block resting on the platform, at this offset along `dir`. */
  fixtures?: { offset: number; type: BlockType }[];
  /** Offset of the takeoff cell; defaults to the far end. */
  takeoffOffset?: number;
  /**
   * Lets a one-way platform sit in another route's open space. It can be jumped
   * through from below, so it does not block that route.
   */
  overlay?: boolean;
}

/**
 * Tracks which cells are built and which must stay open, so later passes
 * cannot block a route that was placed earlier.
 */
class Layout {
  private readonly clearance: Uint8Array;

  constructor(readonly stage: VoxelStage) {
    this.clearance = new Uint8Array(stage.width * stage.height);
  }

  get(x: number, y: number): BlockType {
    return this.stage.getVoxel(x, y, 1);
  }

  set(x: number, y: number, type: BlockType): void {
    this.stage.setVoxel(x, y, 1, type);
  }

  /** True when a block may be built here. */
  isBuildable(x: number, y: number): boolean {
    return (
      this.isOpen(x, y) && this.clearance[this.stage.wrapX(x) + this.stage.width * y] === 0
    );
  }

  /** True when the cell is inside the stage and holds nothing. */
  isOpen(x: number, y: number): boolean {
    return y >= 0 && y < this.stage.height && this.get(x, y) === BlockType.AIR;
  }

  reserve(cells: readonly Cell[]): void {
    for (const cell of cells) {
      this.clearance[this.stage.wrapX(cell.x) + this.stage.width * cell.y] = 1;
    }
  }

  /** Places blocks and their required open space together, or nothing at all. */
  tryCommit(blocks: readonly Block[], open: readonly Cell[], overlay = false): boolean {
    const key = (cell: Cell): string => `${this.stage.wrapX(cell.x)},${cell.y}`;
    const built = new Set(blocks.map(key));
    if (built.size !== blocks.length) return false;
    const fits = (block: Block): boolean =>
      overlay && block.type === BlockType.ONE_WAY_PLATFORM
        ? this.isOpen(block.x, block.y)
        : this.isBuildable(block.x, block.y);
    if (!blocks.every(fits)) return false;
    if (!open.every((cell) => !built.has(key(cell)) && this.isOpen(cell.x, cell.y))) {
      return false;
    }
    for (const block of blocks) this.set(block.x, block.y, block.type);
    this.reserve(open);
    return true;
  }

  /** Captures the layout and returns a function that restores it. */
  snapshot(): () => void {
    const voxels = this.stage.voxels.slice();
    const clearance = this.clearance.slice();
    return () => {
      this.stage.voxels.set(voxels);
      this.clearance.set(clearance);
    };
  }
}

/** Open rows above a platform so the player can stand and walk on it. */
function headroomCells(x: number, y: number, rows: number): Cell[] {
  return Array.from({ length: rows }, (_, row) => ({ x, y: y + row }));
}

/** Cells that must be open to move from `from` to `to`. A pad under the player is exempt. */
function moveClearance(layout: Layout, from: Cell, to: Cell, profile: LaunchProfile): Cell[] {
  const onPad = layout.get(from.x, from.y) === BlockType.BOUNCE_PAD;
  return jumpClearance(from, to, profile).filter(
    (cell) => !(onPad && cell.x === from.x && cell.y === from.y)
  );
}

/** Builds a platform one launch away from `from`, keeping the whole move unobstructed. */
function tryPlatform(
  layout: Layout,
  from: Cell,
  plan: PlatformPlan,
  profile: LaunchProfile = JUMP
): Surface | null {
  const run = plan.dir * (plan.gap + 1);
  if (!canReach(plan.rise, run, profile)) return null;

  const x = from.x + run;
  const y = from.y + plan.rise;
  const fixtures = plan.fixtures ?? [];
  const hasRamp = fixtures.some(
    (fixture) =>
      fixture.type === BlockType.RAMP_UP_LEFT || fixture.type === BlockType.RAMP_UP_RIGHT
  );
  const blocks: Block[] = [];
  const open = moveClearance(layout, from, { x, y }, profile);

  for (let offset = 0; offset < plan.length; offset += 1) {
    const column = x + plan.dir * offset;
    blocks.push({ x: column, y: y - 1, type: plan.type });
    open.push(...headroomCells(column, y, hasRamp ? 4 : 3));
  }
  for (const fixture of fixtures) {
    blocks.push({ x: x + plan.dir * fixture.offset, y, type: fixture.type });
  }

  const solidCells = new Set(blocks.map((block) => `${block.x},${block.y}`));
  const required = open.filter((cell) => !solidCells.has(`${cell.x},${cell.y}`));
  if (!layout.tryCommit(blocks, required, plan.overlay)) return null;

  const takeoffOffset = plan.takeoffOffset ?? plan.length - 1;
  const onFixture = fixtures.some(
    (fixture) => fixture.offset === takeoffOffset && fixture.type !== BlockType.BOUNCE_PAD
  );
  return {
    x,
    y,
    dir: plan.dir,
    length: plan.length,
    takeoff: { x: x + plan.dir * takeoffOffset, y: onFixture ? y + 1 : y },
  };
}

/** One jump of the mandatory route, trying the preferred direction first. */
function tryRouteHop(
  layout: Layout,
  prng: PRNG,
  from: Cell,
  preferred: Direction,
  maxRise: number,
  resting: boolean
): Surface | null {
  for (const dir of [preferred, -preferred as Direction]) {
    for (let candidate = 0; candidate < 24; candidate += 1) {
      const roll = prng.nextFloat();
      const rise = Math.min(maxRise, roll < 0.4 ? 3 : roll < 0.85 ? 2 : 1);
      const gap = prng.nextInt(2, rise === JUMP.maxRise ? 3 : 4);
      const length = resting ? prng.nextInt(7, 9) : prng.nextInt(3, 6);
      const oneWay = !resting && prng.nextFloat() < 0.35;
      const ramp = !resting && !oneWay && length >= 4 && prng.nextFloat() < 0.25;
      const surface = tryPlatform(layout, from, {
        rise,
        gap,
        length,
        dir,
        type: oneWay ? BlockType.ONE_WAY_PLATFORM : BlockType.SOLID,
        fixtures: ramp
          ? [
              {
                offset: length - 1,
                type: dir === 1 ? BlockType.RAMP_UP_RIGHT : BlockType.RAMP_UP_LEFT,
              },
            ]
          : [],
      });
      if (surface) return surface;
    }
  }
  return null;
}

/** A climb on the mandatory route: a ladder up the side of a wall that ends in a ledge. */
function tryRouteLadder(
  layout: Layout,
  prng: PRNG,
  from: Cell,
  dir: Direction,
  maxRise: number
): Surface | null {
  const rise = prng.nextInt(MIN_LADDER_RISE, Math.min(MAX_LADDER_RISE, maxRise));
  const length = prng.nextInt(4, 5);
  const ladderX = from.x + dir;
  const wallX = ladderX + dir;
  const topY = from.y + rise;
  const blocks: Block[] = [{ x: ladderX, y: from.y - 1, type: BlockType.SOLID }];
  const open: Cell[] = headroomCells(ladderX, topY + 1, 2);

  for (let y = from.y; y <= topY; y += 1) {
    blocks.push({ x: ladderX, y, type: BlockType.VINES });
  }
  for (let y = from.y - 1; y < topY - 1; y += 1) {
    blocks.push({ x: wallX, y, type: BlockType.SOLID });
  }
  for (let offset = 0; offset < length; offset += 1) {
    const column = wallX + dir * offset;
    blocks.push({ x: column, y: topY - 1, type: BlockType.SOLID });
    open.push(...headroomCells(column, topY, 3));
  }
  if (!layout.tryCommit(blocks, open)) return null;

  return {
    x: wallX,
    y: topY,
    dir,
    length,
    takeoff: { x: wallX + dir * (length - 1), y: topY },
  };
}

/** Builds the always-climbable spiral from the floor to the summit. */
function buildMainRoute(layout: Layout, prng: PRNG, startX: number): Surface[] | null {
  const summitY = layout.stage.height - 4;
  const route: Surface[] = [];
  let cursor: Cell = { x: startX, y: 1 };
  let dir: Direction = prng.nextFloat() < 0.5 ? 1 : -1;
  let lastRestY = cursor.y;
  let climbedLadder = false;

  while (cursor.y < summitY - 2) {
    const maxRise = summitY - 1 - cursor.y;
    const resting = cursor.y - lastRestY >= REST_INTERVAL;
    const preferred: Direction = prng.nextFloat() < 0.15 ? (-dir as Direction) : dir;
    let surface: Surface | null = null;

    const ladderFits = !climbedLadder && route.length > 1 && maxRise >= MIN_LADDER_RISE;
    if (ladderFits && prng.nextFloat() < 0.15) {
      surface = tryRouteLadder(layout, prng, cursor, dir, maxRise);
    }
    climbedLadder = surface !== null;
    surface ??= tryRouteHop(layout, prng, cursor, preferred, maxRise, resting);
    if (!surface) return null;

    if (resting && !climbedLadder) lastRestY = surface.y;
    route.push(surface);
    cursor = surface.takeoff;
    dir = surface.dir;
  }

  const rise = summitY - cursor.y;
  for (const summitDir of [dir, -dir as Direction]) {
    for (let gap = 2; gap <= 3; gap += 1) {
      const summit = tryPlatform(layout, cursor, {
        rise,
        gap,
        length: 7,
        dir: summitDir,
        type: BlockType.SOLID,
        fixtures: [
          {
            offset: 6,
            type: summitDir === 1 ? BlockType.STAIRS_LEFT : BlockType.STAIRS_RIGHT,
          },
        ],
        takeoffOffset: 3,
      });
      if (summit) return [...route, summit];
    }
  }
  return null;
}

/** Stand cells of a surface that are still open. */
function landingCells(layout: Layout, surface: Surface): Cell[] {
  return Array.from({ length: surface.length }, (_, offset) => ({
    x: surface.x + surface.dir * offset,
    y: surface.y,
  })).filter((cell) => layout.isOpen(cell.x, cell.y));
}

/** Reserves a move from `from` onto any cell of a later route surface, if one is in reach. */
function tryRejoin(
  layout: Layout,
  from: Cell,
  targets: readonly Surface[],
  profile: LaunchProfile
): boolean {
  const { width } = layout.stage;
  // Highest targets first: they skip the most of the main route.
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    for (const cell of landingCells(layout, targets[index]!)) {
      const wrapped = layout.stage.wrapX(cell.x - from.x);
      const run = wrapped > width / 2 ? wrapped - width : wrapped;
      const rise = cell.y - from.y;
      if (rise < -3 || !canReach(rise, run, profile)) continue;
      const clearance = moveClearance(layout, from, { x: from.x + run, y: cell.y }, profile);
      if (clearance.every((swept) => layout.isOpen(swept.x, swept.y))) {
        layout.reserve(clearance);
        return true;
      }
    }
  }
  return false;
}

type BranchKind = 'bounce' | 'risk';

/** A jump-through ledge above any cell of a route surface, where a side path starts. */
function trySpringboard(layout: Layout, prng: PRNG, surface: Surface): Surface | null {
  const cells = landingCells(layout, surface);
  if (cells.length === 0) return null;

  return tryPlatform(layout, cells[prng.nextInt(0, cells.length - 1)]!, {
    rise: JUMP.maxRise,
    gap: prng.nextInt(0, 2),
    length: 3,
    dir: prng.nextFloat() < 0.5 ? 1 : -1,
    type: BlockType.ONE_WAY_PLATFORM,
    overlay: true,
  });
}

/** The next platform of a side path: pads launch higher, crumbling lines leap further. */
function tryBranchPlatform(
  layout: Layout,
  prng: PRNG,
  from: Cell,
  dir: Direction,
  kind: BranchKind,
  profile: LaunchProfile
): Surface | null {
  if (kind === 'bounce') {
    return tryPlatform(
      layout,
      from,
      {
        rise: profile === PAD_LAUNCH ? prng.nextInt(4, 6) : prng.nextInt(2, 3),
        gap: prng.nextInt(0, 3),
        length: 3,
        dir,
        type: BlockType.SOLID,
        fixtures: [{ offset: 2, type: BlockType.BOUNCE_PAD }],
      },
      profile
    );
  }
  const length = prng.nextInt(2, 4);
  return tryPlatform(layout, from, {
    rise: prng.nextFloat() < 0.8 ? 3 : 2,
    gap: prng.nextInt(2, 3),
    length,
    dir,
    type: BlockType.CRUMBLE_PLATFORM,
    fixtures: length === 4 ? [{ offset: 2, type: BlockType.HAZARD_SPIKE }] : [],
  });
}

interface BranchSearch {
  kind: BranchKind;
  route: readonly Surface[];
  source: number;
  goal: Surface;
  /** Platforms that may still be tried before giving up. */
  budget: number;
}

/**
 * Depth-first search that grows a side path until it can rejoin the main route far
 * enough ahead to be a shortcut. `platforms` counts the springboard.
 */
function extendBranch(
  layout: Layout,
  prng: PRNG,
  search: BranchSearch,
  from: Cell,
  platforms: number
): boolean {
  const { kind, route, source, goal } = search;
  // The first bounce platform is reached by a normal jump; later moves leave from a pad.
  const profile = kind === 'bounce' && platforms >= 2 ? PAD_LAUNCH : JUMP;
  const targets = route.slice(source + platforms + (kind === 'bounce' ? 3 : 2));
  if (platforms >= 2 && tryRejoin(layout, from, targets, profile)) return true;
  if (platforms >= MAX_BRANCH_PLATFORMS) return false;

  const { width } = layout.stage;
  const heading: Direction = layout.stage.wrapX(goal.x - from.x) <= width / 2 ? 1 : -1;
  let tried = 0;

  for (let candidate = 0; candidate < 16 && tried < 3 && search.budget > 0; candidate += 1) {
    const dir: Direction = prng.nextFloat() < 0.35 ? (-heading as Direction) : heading;
    const restore = layout.snapshot();
    const next = tryBranchPlatform(layout, prng, from, dir, kind, profile);
    if (!next) continue;

    tried += 1;
    search.budget -= 1;
    if (extendBranch(layout, prng, search, next.takeoff, platforms + 1)) return true;
    restore();
  }
  return false;
}

/**
 * An optional faster line: leaves the main route, climbs over bounce pads or
 * crumbling platforms, and rejoins further ahead.
 */
function tryBranch(
  layout: Layout,
  prng: PRNG,
  route: readonly Surface[],
  source: number,
  kind: BranchKind
): boolean {
  // Steer toward a platform well above, usually on the next loop of the spiral.
  const goals = route.slice(source + 5).filter((surface) => {
    const climb = surface.y - route[source]!.y;
    return climb >= 8 && climb <= 18;
  });
  if (goals.length === 0) return false;
  const goal = goals[prng.nextInt(0, goals.length - 1)]!;

  const restore = layout.snapshot();
  const springboard = trySpringboard(layout, prng, route[source]!);
  if (!springboard) return false;

  const search: BranchSearch = { kind, route, source, goal, budget: 40 };
  if (extendBranch(layout, prng, search, springboard.takeoff, 1)) return true;
  restore();
  return false;
}

/** A tall ladder from one loop of the spiral straight up to a much later platform. */
function tryExpressLadder(
  layout: Layout,
  route: readonly Surface[],
  source: number
): boolean {
  const origin = route[source]!;
  const { width } = layout.stage;

  for (let index = route.length - 1; index >= source + 5; index -= 1) {
    const target = route[index]!;
    const rise = target.y - origin.y;
    if (rise < 8 || rise > 18) continue;

    // The ladder runs just outside either end of the target platform.
    for (const [x, step] of [
      [target.x - target.dir, target.dir],
      [target.x + target.dir * target.length, -target.dir],
    ] as const) {
      // The foot must be on the source platform or one column off either end.
      const alongOrigin = layout.stage.wrapX((x - origin.x) * origin.dir);
      if (alongOrigin > origin.length && alongOrigin !== width - 1) continue;
      if (!layout.isOpen(x + step, target.y)) continue;

      const rows = Array.from({ length: rise + 1 }, (_, row) => origin.y + row);
      if (!rows.every((y) => layout.isOpen(x, y))) continue;
      const crowded = rows.some((y) =>
        [-2, -1, 1, 2].some((side) => layout.get(x + side, y) === BlockType.VINES)
      );
      if (crowded) continue;
      if (!layout.isOpen(x, target.y + 1)) continue;

      const support = layout.get(x, origin.y - 1);
      if (support === BlockType.AIR) {
        if (!layout.isBuildable(x, origin.y - 1)) continue;
        layout.set(x, origin.y - 1, BlockType.SOLID);
      }
      for (const y of rows) layout.set(x, y, BlockType.VINES);
      return true;
    }
  }
  return false;
}

/** Adds a spread of optional speed lines across the height of the tower. */
function addSpeedLines(layout: Layout, prng: PRNG, route: readonly Surface[]): void {
  const wanted = Math.min(9, Math.max(1, Math.round(layout.stage.height / 10)));
  const sources = route.length - 5;
  if (sources <= 0) return;
  // Crumbling lines are the hardest to fit, so they get first pick of the space.
  const kinds = ['risk', 'bounce', 'ladder'] as const;
  const ladderLimit = Math.ceil(wanted / kinds.length);
  let ladders = 0;

  for (let line = 0; line < wanted; line += 1) {
    const bandStart = Math.floor((line * sources) / wanted);
    let placed = false;
    // Fall back to the other kinds when the preferred one does not fit anywhere.
    for (let alternative = 0; alternative < kinds.length && !placed; alternative += 1) {
      const kind = kinds[(line + alternative) % kinds.length]!;
      if (kind === 'ladder' && ladders >= ladderLimit) continue;
      for (let attempt = 0; attempt < 30 && !placed; attempt += 1) {
        // Search near this line's height band first, then anywhere on the route.
        const source =
          attempt < 15
            ? Math.min(sources - 1, bandStart + prng.nextInt(0, 3))
            : prng.nextInt(0, sources - 1);
        placed =
          kind === 'ladder'
            ? tryExpressLadder(layout, route, source)
            : tryBranch(layout, prng, route, source, kind);
        if (placed && kind === 'ladder') ladders += 1;
      }
    }
  }
}

/** Treasure at the end of short side detours off the main route. */
function addChestDetours(layout: Layout, prng: PRNG, route: readonly Surface[]): void {
  const wanted = Math.min(4, Math.max(1, Math.floor(layout.stage.height / 12)));

  for (let chest = 0; chest < wanted; chest += 1) {
    const bandStart = Math.floor((chest * route.length) / wanted);
    const bandEnd = Math.floor(((chest + 1) * route.length) / wanted) - 1;

    for (let attempt = 0; attempt < 60; attempt += 1) {
      const source =
        route[
          attempt < 40
            ? prng.nextInt(bandStart, Math.max(bandStart, bandEnd))
            : prng.nextInt(0, route.length - 1)
        ]!;
      const detour = trySpringboard(layout, prng, source);
      if (!detour) continue;

      const { x, y } = detour.takeoff;
      layout.set(x, y, BlockType.CHEST);
      layout.stage.addEntity(BlockType.CHEST, x, y, 1);
      break;
    }
  }
}

/** Places one recovery structure with breathing room around it. */
function tryFiller(layout: Layout, prng: PRNG, x: number, y: number): boolean {
  const length = prng.nextInt(3, 5);
  const roll = prng.nextFloat();
  const blocks: Block[] = [];
  const type = roll < 0.4 ? BlockType.ONE_WAY_PLATFORM : BlockType.SOLID;

  for (let offset = 0; offset < length; offset += 1) {
    blocks.push({ x: x + offset, y, type });
  }
  if (roll >= 0.65 && roll < 0.8 && length >= 4) {
    blocks.push({ x: x + prng.nextInt(1, length - 2), y: y + 1, type: BlockType.HAZARD_SPIKE });
  } else if (roll >= 0.8) {
    // A short ladder hanging off one end lets a falling player climb back up.
    const side = prng.nextFloat() < 0.5 ? x - 1 : x + length;
    for (let drop = 0; drop < 3; drop += 1) {
      blocks.push({ x: side, y: y - drop, type: BlockType.VINES });
    }
  }

  for (let column = x - 1; column <= x + length; column += 1) {
    for (let row = y - 2; row <= y + 2; row += 1) {
      if (!layout.isOpen(column, row)) return false;
    }
  }
  return layout.tryCommit(blocks, []);
}

/** Drops recovery structures into any large empty area left between the routes. */
function fillGaps(layout: Layout, prng: PRNG): void {
  const { width, height } = layout.stage;

  const isEmpty = (x: number, y: number, columns: number, rows: number): boolean => {
    for (let column = x; column < x + columns; column += 1) {
      for (let row = y; row < y + rows; row += 1) {
        if (!layout.isOpen(column, row)) return false;
      }
    }
    return true;
  };

  // Rows 0-2 stay clear so the player can run along the base floor.
  for (let y = 3; y + FILL_HEIGHT <= height - 1; y += 1) {
    const shift = prng.nextInt(0, width - 1);
    for (let step = 0; step < width; step += 1) {
      const x = shift + step;
      if (!isEmpty(x, y, FILL_WIDTH, FILL_HEIGHT)) continue;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const fillerX = x + prng.nextInt(1, 2);
        if (tryFiller(layout, prng, fillerX, y + prng.nextInt(1, FILL_HEIGHT - 2))) break;
      }
    }
  }

  // Jump arcs can crowd every filler out of an area, so the largest holes get a ledge.
  for (let y = 3; y + MAX_EMPTY_HEIGHT <= height - 1; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (isEmpty(x, y, MAX_EMPTY_WIDTH, MAX_EMPTY_HEIGHT)) placeThinLedge(layout, x, y);
    }
  }
}

/**
 * A jump-through ledge inside an empty area. It may sit in a route's open space
 * because it never blocks a jump from below.
 */
function placeThinLedge(layout: Layout, x: number, y: number): void {
  // Middle rows first, keeping the ledge clear of whatever borders the area.
  for (const row of [2, 3, 1, 4]) {
    for (let offset = 3; offset + 3 < MAX_EMPTY_WIDTH; offset += 1) {
      const blocks = [0, 1, 2].map((step) => ({
        x: x + offset + step,
        y: y + row,
        type: BlockType.ONE_WAY_PLATFORM,
      }));
      if (layout.tryCommit(blocks, [], true)) return;
    }
  }
}

function buildAttempt(
  seed: number,
  width: number,
  height: number,
  depth: number
): VoxelStage | null {
  const prng = new PRNG(seed);
  const stage = new VoxelStage(0, width, height, depth);
  const layout = new Layout(stage);

  // 1. Base floor and a reserved start position.
  for (let x = 0; x < width; x++) layout.set(x, 0, BlockType.SOLID);
  const startX = prng.nextInt(4, 10);
  layout.reserve(headroomCells(startX, 1, 3));

  // 2. Mandatory route first, so everything else builds around it.
  const route = buildMainRoute(layout, prng, startX);
  if (!route) return null;

  // 3. Portals.
  const summit = route[route.length - 1]!;
  layout.set(startX, 1, BlockType.PORTAL_START);
  stage.addEntity(BlockType.PORTAL_START, startX, 1, 1);
  layout.set(summit.takeoff.x, summit.takeoff.y, BlockType.PORTAL_EXIT);
  stage.addEntity(BlockType.PORTAL_EXIT, summit.takeoff.x, summit.takeoff.y, 1);

  // 4. Optional content, from most to least constrained.
  addSpeedLines(layout, prng, route);
  addChestDetours(layout, prng, route);
  fillGaps(layout, prng);

  return stage;
}

/**
 * Procedural Temple Generator:
 * Builds a spiral route that is climbable with baseline jumps, then adds faster
 * optional lines, treasure detours and recovery ledges around it.
 */
export function generateStage(
  seed: number,
  config: LevelGenerationConfig = {}
): VoxelStage {
  const width = config.width ?? WORLD_CONSTANTS.STAGE_WIDTH;
  const height = config.height ?? WORLD_CONSTANTS.STAGE_HEIGHT;
  const depth = config.depth ?? WORLD_CONSTANTS.STAGE_DEPTH;

  const requirements = [
    ['seed', seed, 0],
    ['width', width, MIN_WIDTH],
    ['height', height, MIN_HEIGHT],
    ['depth', depth, MIN_DEPTH],
  ] as const;
  for (const [name, value, minimum] of requirements) {
    if (!Number.isInteger(value) || value < minimum) {
      throw new StageGenerationError(`Stage ${name} must be an integer of at least ${minimum}.`);
    }
  }

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    // Retries use a derived seed so the result stays deterministic.
    const stage = buildAttempt(
      (seed + Math.imul(attempt, 0x9e3779b9)) >>> 0,
      width,
      height,
      depth
    );
    if (stage && movesToExit(stage) !== null) {
      placeTorches(stage, seed);
      return stage;
    }
  }

  throw new StageGenerationError(
    `No climbable ${width}x${height} stage found for seed ${seed} in ${ATTEMPTS} attempts.`
  );
}

/** Physical dimensions of the core cylinder inside a generated stage. */
export interface CoreDimensions {
  radius: number;
  height: number;
}

/** Fraction of a block kept between the core and the inner block faces. */
const CORE_CLEARANCE_RATIO = 0.05;

/** Derives the core from the generated footprint rather than scene constants. */
export function getCoreDimensions(stage: VoxelStage, blockSize: number): CoreDimensions {
  return {
    radius:
      (stage.width * blockSize) / (2 * Math.PI) -
      blockSize / 2 -
      blockSize * CORE_CLEARANCE_RATIO,
    height: stage.height * blockSize,
  };
}

/**
 * Converts a 3D VoxelChunk into a flattened 2D grid slice at a given Z depth.
 */
export function chunkTo2DGrid(chunk: VoxelStage, zDepth: number = 1): BlockType[][] {
  const grid: BlockType[][] = [];
  for (let y = 0; y < chunk.height; y++) {
    const row: BlockType[] = [];
    for (let x = 0; x < chunk.width; x++) {
      row.push(chunk.getVoxel(x, y, zDepth));
    }
    grid.push(row);
  }
  return grid;
}
