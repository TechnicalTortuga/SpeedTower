import { beforeAll, describe, expect, it } from 'vitest';
import { BlockType } from '../block_types';
import { generateStage, StageGenerationError } from '../generator';
import { findReachableCells, movesToExit } from '../reachability';
import { VoxelStage } from '../stage';

/** Builds a small stage with a floor, start portal, exit portal and extra blocks. */
function handBuilt(
  exit: [number, number],
  blocks: readonly [number, number, BlockType][] = []
): VoxelStage {
  const stage = new VoxelStage(0, 24, 16, 2);
  for (let x = 0; x < stage.width; x += 1) stage.setVoxel(x, 0, 1, BlockType.SOLID);
  for (const [x, y, type] of blocks) stage.setVoxel(x, y, 1, type);
  stage.addEntity(BlockType.PORTAL_START, 2, 1, 1);
  stage.addEntity(BlockType.PORTAL_EXIT, exit[0], exit[1], 1);
  return stage;
}

function ledge(x: number, y: number, type = BlockType.SOLID): [number, number, BlockType][] {
  return [0, 1, 2].map((offset) => [x + offset, y, type]);
}

describe('movement envelope', () => {
  it('clears a three-row rise but not a four-row rise', () => {
    expect(movesToExit(handBuilt([6, 4], ledge(5, 3)))).not.toBeNull();
    expect(movesToExit(handBuilt([6, 5], ledge(5, 4)))).toBeNull();
  });

  it('needs shortcuts for bounce pads and crumbling platforms', () => {
    const pad = handBuilt([7, 7], [[4, 1, BlockType.BOUNCE_PAD], ...ledge(6, 6)]);
    expect(movesToExit(pad)).toBeNull();
    expect(movesToExit(pad, { allowShortcuts: true })).not.toBeNull();

    const crumble = handBuilt([6, 3], ledge(5, 2, BlockType.CRUMBLE_PLATFORM));
    expect(movesToExit(crumble)).toBeNull();
    expect(movesToExit(crumble, { allowShortcuts: true })).not.toBeNull();
  });

  it('jumps through one-way platforms but not solid ceilings', () => {
    expect(
      movesToExit(handBuilt([2, 3], ledge(1, 2, BlockType.ONE_WAY_PLATFORM)))
    ).not.toBeNull();

    const ceiling: [number, number, BlockType][] = Array.from({ length: 24 }, (_, x) => [
      x,
      3,
      BlockType.SOLID,
    ]);
    expect(movesToExit(handBuilt([6, 4], ceiling))).toBeNull();
  });

  it('wraps jumps across the seam', () => {
    const reachable = findReachableCells(handBuilt([23, 3], ledge(22, 2)));
    expect(reachable.has(0 + 24 * 3)).toBe(true);
  });
});

describe.each([
  { width: 50, height: 72, seeds: 300 },
  { width: 48, height: 96, seeds: 30 },
])('generated $width x $height towers', { timeout: 60_000 }, ({ width, height, seeds }) => {
  let stages: VoxelStage[] = [];

  beforeAll(() => {
    stages = Array.from({ length: seeds }, (_, seed) => generateStage(seed, { width, height }));
  }, 180_000);

  it('can always be climbed without boosts', () => {
    for (const stage of stages) expect(movesToExit(stage)).not.toBeNull();
  });

  it('places four chests that can all be reached', () => {
    for (const stage of stages) {
      const reachable = findReachableCells(stage);
      const chests = stage.entities.filter((entity) => entity.type === BlockType.CHEST);
      expect(chests).toHaveLength(4);
      for (const chest of chests) {
        expect(reachable.has(chest.x + width * chest.y)).toBe(true);
      }
    }
  });

  it('leaves no empty area of 10 x 6 blocks', () => {
    for (const stage of stages) {
      for (let y = 3; y + 6 <= height - 1; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const occupied = Array.from({ length: 60 }, (_, i) =>
            stage.getVoxel(x + (i % 10), y + Math.floor(i / 10), 1)
          ).some((type) => type !== BlockType.AIR);
          expect(occupied, `empty area at ${x},${y}`).toBe(true);
        }
      }
    }
  });

  it('offers faster optional lines in most towers', () => {
    const faster = stages.filter(
      (stage) => movesToExit(stage, { allowShortcuts: true })! < movesToExit(stage)!
    );
    const using = (type: BlockType): number =>
      stages.filter((stage) => stage.voxels.includes(type)).length;

    expect(faster.length).toBeGreaterThanOrEqual(seeds * 0.8);
    expect(using(BlockType.BOUNCE_PAD)).toBeGreaterThanOrEqual(seeds * 0.9);
    expect(using(BlockType.CRUMBLE_PLATFORM)).toBeGreaterThanOrEqual(seeds * 0.3);
  });
});

describe('generation boundaries', () => {
  it('is deterministic and varies between seeds', () => {
    expect(generateStage(77).voxels).toEqual(generateStage(77).voxels);
    expect(generateStage(77).voxels).not.toEqual(generateStage(78).voxels);
  });

  it('handles the smallest supported stage', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      expect(movesToExit(generateStage(seed, { width: 24, height: 12 }))).not.toBeNull();
    }
  });

  it('rejects unusable configurations', () => {
    expect(() => generateStage(1, { width: 12 })).toThrow(StageGenerationError);
    expect(() => generateStage(1, { height: 8 })).toThrow(StageGenerationError);
    expect(() => generateStage(1, { depth: 1 })).toThrow(StageGenerationError);
    expect(() => generateStage(-1)).toThrow(StageGenerationError);
  });
});
