import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BLOCK_SIZE } from '../../shared/constants';
import { BlockType } from '../../world/block_types';
import { Layer, type BlockCell, type CubeSpec, type ModelSpec } from '../layer';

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

  it('renders non-solid blocks as full cubes', () => {
    const grid: BlockType[][] = [
      Array.from({ length: 8 }, (_, column) =>
        column === 0 ? BlockType.CHEST : BlockType.AIR
      ),
    ];
    const layer = new Layer({ circumference: 8 * BLOCK_SIZE, grid });
    const stats = layer.getStats();

    expect(stats.customBlocks).toBe(1);
    expect(stats.faces).toBe(6);
    expect(stats.vertices).toBe(24);
    expect(stats.triangles).toBe(12);

    const positions = layer.mesh.geometry.getAttribute('position');
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    for (let index = 0; index < positions.count; index += 1) {
      sumX += positions.getX(index);
      sumY += positions.getY(index);
      sumZ += positions.getZ(index);
    }
    const centreRadius = Math.hypot(sumX / positions.count, sumZ / positions.count);

    expect(centreRadius).toBeCloseTo(layer.radius, 5);
    expect(sumY / positions.count).toBeCloseTo(BLOCK_SIZE / 2, 5);

    layer.dispose();
  });

  it('allows a block type to supply its own cubes', () => {
    const makeCube = (cell: BlockCell): CubeSpec => ({
      center: new THREE.Vector3(0, cell.bottom, 0),
      angle: cell.startAngle,
      size: cell.size,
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
      customBuilders: new Map([[BlockType.CHEST, (cell) => [makeCube(cell), makeCube(cell)]]]),
    });
    const stats = layer.getStats();

    expect(stats.customBlocks).toBe(1);
    expect(stats.faces).toBe(12);

    layer.dispose();
  });

  it('merges imported model geometry into the chunk mesh', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)
    );
    geometry.setIndex([0, 1, 2]);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();

    const makeModel = (cell: BlockCell): ModelSpec => ({
      geometry,
      matrix: new THREE.Matrix4(),
      color: cell.color,
    });
    const grid: BlockType[][] = [
      Array.from({ length: 8 }, (_, column) =>
        column === 0 ? BlockType.HAZARD_SPIKE : BlockType.AIR
      ),
    ];
    const layer = new Layer({
      circumference: 8 * BLOCK_SIZE,
      grid,
      customBuilders: new Map([[BlockType.HAZARD_SPIKE, (cell) => [makeModel(cell)]]]),
    });
    const stats = layer.getStats();

    expect(stats.customBlocks).toBe(1);
    expect(stats.triangles).toBe(1);
    expect(stats.vertices).toBe(3);
    expect(layer.mesh.geometry.getIndex()?.count).toBe(3);

    layer.dispose();
    geometry.dispose();
  });

  it('lets an explicit custom builder override solid classification', () => {
    const cube: CubeSpec = {
      center: new THREE.Vector3(0, 0, 0),
      angle: 0,
      size: BLOCK_SIZE,
      color: 0xffffff,
    };
    const grid: BlockType[][] = [
      Array.from({ length: 8 }, (_, column) =>
        column === 0 ? BlockType.RAMP_UP_RIGHT : BlockType.AIR
      ),
    ];
    const layer = new Layer({
      circumference: 8 * BLOCK_SIZE,
      grid,
      customBuilders: new Map([[BlockType.RAMP_UP_RIGHT, () => [cube]]]),
    });
    const stats = layer.getStats();

    expect(stats.solidBlocks).toBe(0);
    expect(stats.customBlocks).toBe(1);
    expect(stats.faces).toBe(6);

    layer.dispose();
  });

  it('restores triangle winding for mirrored models', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)
    );
    geometry.setIndex([0, 1, 2]);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();

    const grid: BlockType[][] = [
      Array.from({ length: 8 }, (_, column) =>
        column === 0 ? BlockType.HAZARD_SPIKE : BlockType.AIR
      ),
    ];
    const layer = new Layer({
      circumference: 8 * BLOCK_SIZE,
      grid,
      customBuilders: new Map([
        [
          BlockType.HAZARD_SPIKE,
          (cell): ModelSpec[] => [
            {
              geometry,
              matrix: new THREE.Matrix4().makeScale(-1, 1, 1),
              color: cell.color,
            },
          ],
        ],
      ]),
    });
    const indices = layer.mesh.geometry.getIndex();

    expect(indices?.getX(0)).toBe(0);
    expect(indices?.getX(1)).toBe(2);
    expect(indices?.getX(2)).toBe(1);

    layer.dispose();
    geometry.dispose();
  });
});
