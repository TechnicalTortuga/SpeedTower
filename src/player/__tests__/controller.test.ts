import { describe, expect, it } from 'vitest';
import { BlockType } from '../../world/block_types';
import { VoxelStage } from '../../world/stage';
import { LevelWorld } from '../collision';
import { createPlayer, stepPlayer, type MoveInput, type PlayerState } from '../controller';
import { KeyboardInput } from '../input';

type Block = readonly [number, number, BlockType];

function world(blocks: readonly Block[] = []): LevelWorld {
  const stage = new VoxelStage(0, 24, 20, 2);
  for (let x = 0; x < stage.width; x += 1) stage.setVoxel(x, 0, 1, BlockType.SOLID);
  for (const [x, y, type] of blocks) stage.setVoxel(x, y, 1, type);
  return new LevelWorld(stage);
}

const column = (x: number, from: number, to: number, type = BlockType.SOLID): Block[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [x, from + i, type]);

const row = (from: number, to: number, y: number, type = BlockType.SOLID): Block[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [from + i, y, type]);

const IDLE: MoveInput = { move: 0, climb: 0, jumpPressed: false };

/** Runs the same input for several steps; a jump press counts only on the first. */
function run(
  player: PlayerState,
  level: LevelWorld,
  ticks: number,
  input: Partial<MoveInput> = {}
): void {
  for (let tick = 0; tick < ticks; tick += 1) {
    const jumpPressed = tick === 0 && (input.jumpPressed ?? false);
    stepPlayer(player, { ...IDLE, ...input, jumpPressed }, level);
  }
}

function apex(player: PlayerState, level: LevelWorld, input: Partial<MoveInput>): number {
  let highest = player.y;
  for (let tick = 0; tick < 120; tick += 1) {
    stepPlayer(player, { ...IDLE, ...input, jumpPressed: tick === 0 }, level);
    highest = Math.max(highest, player.y);
  }
  return highest;
}

describe('running and jumping', () => {
  it('stands on the floor and runs at six blocks per second', () => {
    const player = createPlayer(2.5, 1);
    run(player, world(), 120, { move: 1 });
    expect(player.x).toBeCloseTo(8.5, 5);
    expect(player.y).toBe(1);
    expect(player.grounded).toBe(true);
  });

  it('jumps a little over two blocks and lands again', () => {
    const player = createPlayer(2.5, 1);
    expect(apex(player, world(), {}) - 1).toBeCloseTo(2.08, 1);
    expect(player.y).toBe(1);
    expect(player.grounded).toBe(true);
  });

  it('stops at walls without entering them', () => {
    const player = createPlayer(2.5, 1);
    run(player, world(column(6, 1, 4)), 120, { move: 1 });
    expect(player.x).toBeCloseTo(6 - 0.35, 5);
  });

  it('wraps around the tower', () => {
    const player = createPlayer(23.5, 1);
    const level = world(column(2, 1, 4));
    run(player, level, 120, { move: 1 });
    expect(player.x).toBeCloseTo(26 - 0.35, 5);
  });

  it('passes up through one-way platforms and lands on them', () => {
    const player = createPlayer(2.5, 1);
    run(player, world(row(1, 3, 2, BlockType.ONE_WAY_PLATFORM)), 120, { jumpPressed: true });
    expect(player.y).toBe(3);
  });

  it('hits solid ceilings', () => {
    const player = createPlayer(2.5, 1);
    expect(apex(player, world(row(1, 3, 3)), {})).toBeCloseTo(3 - 1.6, 5);
  });

  it('still jumps just after walking off a ledge', () => {
    const level = world(row(0, 3, 5));
    const player = createPlayer(3.5, 6);
    while (player.grounded) run(player, level, 1, { move: 1 });
    run(player, level, 1, { move: 1, jumpPressed: true });
    expect(player.vy).toBeGreaterThan(9);
  });
});

describe('ladders', () => {
  const blocks: Block[] = [
    ...column(5, 1, 6, BlockType.VINES),
    ...column(6, 1, 4),
    ...row(6, 10, 5),
  ];

  it('climbs faster than running and stops level with the top', () => {
    const level = world(blocks);
    const player = createPlayer(5.5, 1);
    run(player, level, 30, { climb: 1 });
    expect(player.y - 1).toBeCloseTo(2.5, 1);
    run(player, level, 120, { climb: 1 });
    expect(player.y).toBe(7);
    expect(player.climbing).toBe(true);
  });

  it('steps off the top onto a ledge', () => {
    const level = world(blocks);
    const player = createPlayer(5.5, 1);
    run(player, level, 120, { climb: 1 });
    run(player, level, 90, { move: 1 });
    expect(player.y).toBe(6);
    expect(player.x).toBeGreaterThan(6.5);
    expect(player.grounded).toBe(true);
  });

  it('climbs down from the ledge', () => {
    const level = world(blocks);
    const player = createPlayer(5.9, 6);
    run(player, level, 120, { climb: -1 });
    expect(player.y).toBe(1);
    expect(player.grounded).toBe(true);
  });

  it('can be jumped off while holding up', () => {
    const level = world(column(5, 1, 6, BlockType.VINES));
    const player = createPlayer(5.5, 1);
    run(player, level, 30, { climb: 1 });
    run(player, level, 5, { climb: 1, jumpPressed: true });
    expect(player.climbing).toBe(false);
    expect(player.vy).toBeGreaterThan(8);
  });
});

describe('walls', () => {
  it('slides slowly while pushing into a wall', () => {
    const level = world(column(6, 1, 18));
    const player = createPlayer(5.65, 12);
    player.grounded = false;
    run(player, level, 60, { move: 1 });
    expect(player.vy).toBe(-3);
  });

  it('jumps up and away from a wall', () => {
    const level = world(column(6, 1, 18));
    const player = createPlayer(5.65, 8);
    player.grounded = false;
    run(player, level, 5, { move: 1 });
    run(player, level, 1, { jumpPressed: true });
    expect(player.vy).toBeGreaterThan(9);
    expect(player.vx).toBeLessThan(-6);
  });

  it('cannot jump in open air', () => {
    const player = createPlayer(5.5, 8);
    player.grounded = false;
    run(player, world(), 1, { jumpPressed: true });
    expect(player.vy).toBeLessThan(0);
  });
});

describe('slopes and fragile blocks', () => {
  it.each([
    [BlockType.RAMP_UP_RIGHT, 3.5, 1],
    [BlockType.RAMP_UP_LEFT, 9.5, -1],
  ] as const)('walks up ramp %i onto the block beyond', (type, x, move) => {
    const level = world([[6, 1, type], ...(move === 1 ? row(7, 10, 1) : row(2, 5, 1))]);
    const player = createPlayer(x, 1);
    run(player, level, 100, { move });
    expect(player.y).toBe(2);
    expect(player.grounded).toBe(true);
  });

  it('treats the tall side of a ramp as a wall', () => {
    const player = createPlayer(9.5, 1);
    run(player, world([[6, 1, BlockType.RAMP_UP_RIGHT]]), 120, { move: -1 });
    expect(player.x).toBeCloseTo(7.35, 5);
  });

  it('steps up stairs', () => {
    const player = createPlayer(3.5, 1);
    run(player, world([[6, 1, BlockType.STAIRS_RIGHT], ...row(7, 10, 1)]), 100, { move: 1 });
    expect(player.y).toBe(2);
  });

  it('collapses a crumbling platform shortly after it is stood on', () => {
    const level = world(row(4, 6, 4, BlockType.CRUMBLE_PLATFORM));
    const player = createPlayer(5.5, 5);
    const tick = (count: number): void => {
      for (let i = 0; i < count; i += 1) {
        level.update(1 / 120);
        run(player, level, 1);
      }
    };
    tick(30);
    expect(player.y).toBe(5);
    tick(120);
    expect(player.y).toBe(1);
    level.reset();
    expect(level.blockAt(5, 4)).toBe(BlockType.CRUMBLE_PLATFORM);
  });
});

describe('keyboard input', () => {
  it('maps screen directions to columns and reports each press once', () => {
    const input = new KeyboardInput();
    input.press('KeyD');
    input.press('Space');
    expect(input.takeTick()).toMatchObject({ move: -1, jumpPressed: true });
    input.press('Space');
    expect(input.takeTick()).toMatchObject({ move: -1, jumpPressed: false });
    input.press('ArrowLeft');
    expect(input.takeTick().move).toBe(0);
    input.clear();
    expect(input.takeTick().move).toBe(0);
  });

  it('ignores unrelated keys', () => {
    expect(new KeyboardInput().press('KeyP')).toBe(false);
  });
});
