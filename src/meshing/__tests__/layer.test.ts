import { describe, expect, it } from 'vitest';
import { BLOCK_SIZE } from '../../shared/constants';
import { BlockType } from '../../world/block_types';
import { Layer, type BlockCell, type CurvedQuadSpec } from '../layer';

describe('Layer', () => {
  it('skips air and sends non-solid blocks to custom builders', () => {
    const grid: BlockType[][] = [
      [BlockType.SOLID, BlockType.AIR, BlockType.SOLID, BlockType.CHEST],
      [BlockType.SOLID, BlockType.SOLID, BlockType.AIR, BlockType.AIR],
    ];
    const layer = new Layer({ circumference: 4 * BLOCK_SIZE, grid });
    const stats = layer.getStats();

    expect(stats.solidBlocks).toBe(4);
    expect(stats.customBlocks).toBe(1);
    expect(stats.vertices).toBeGreaterThan(0);
    expect(layer.mesh.geometry.getIndex()?.count).toBe(stats.triangles * 3);

    layer.dispose();
  });

  it('culls side faces across the wrapped seam', () => {
    const grid = [Array.from({ length: 4 }, () => BlockType.SOLID)];
    const layer = new Layer({ circumference: 4 * BLOCK_SIZE, grid });

    // Four faces per block remain: outer, inner, top and bottom.
    expect(layer.getStats().faces).toBe(16);

    layer.dispose();
  });

  it('tiles chunks without emitting side faces at a shared seam', () => {
    const grid = [Array.from({ length: 4 }, () => BlockType.SOLID)];
    const circumference = 4 * BLOCK_SIZE;
    const first = new Layer({ circumference, grid, columnOffset: 0, columnSpan: 2 });
    const second = new Layer({ circumference, grid, columnOffset: 2, columnSpan: 2 });

    // Two columns per chunk, four remaining faces each: outer, inner, top and bottom.
    expect(first.getStats().faces).toBe(8);
    expect(second.getStats().faces).toBe(8);
    expect(first.columnSpan + second.columnSpan).toBe(first.columnCount);

    first.dispose();
    second.dispose();
  });

  it('allows a block type to supply its own curved quads', () => {
    const makeQuad = (cell: BlockCell): CurvedQuadSpec => ({
      radius: cell.outerRadius + 0.02,
      startAngle: cell.startAngle,
      endAngle: cell.endAngle,
      bottom: cell.bottom,
      top: cell.top,
      color: cell.color,
    });

    const grid: BlockType[][] = [
      Array.from({ length: 8 }, (_, column) =>
        column === 0 ? BlockType.CHEST : BlockType.AIR
      ),
    ];
    const layer = new Layer({
      circumference: 8 * BLOCK_SIZE,
      grid,
      customBuilders: new Map([[BlockType.CHEST, (cell) => [makeQuad(cell), makeQuad(cell)]]]),
    });
    const stats = layer.getStats();

    expect(stats.solidBlocks).toBe(0);
    expect(stats.customBlocks).toBe(1);
    expect(stats.faces).toBe(2);

    layer.dispose();
  });
});
