import * as THREE from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import rampModel from '../../assets/models/ramp.obj?raw';
import type { BlockCell } from '../../meshing/layer';
import { BlockType } from '../../world/block_types';
import { loadLevelAssets } from '../level_view';

const COLUMN_ANGLE = (2 * Math.PI) / 50;

const CELL: BlockCell = {
  column: 0,
  row: 0,
  type: BlockType.RAMP_UP_RIGHT,
  radius: 1592,
  innerRadius: 1492,
  outerRadius: 1692,
  startAngle: 0,
  endAngle: COLUMN_ANGLE,
  bottom: 0,
  top: 200,
  size: 200,
  color: 0xffffff,
};

describe('ramp meshes', () => {
  afterAll(() => vi.unstubAllGlobals());

  it('rise in the direction collision expects', async () => {
    // Only the ramps are inspected, so every model request can return the ramp.
    vi.stubGlobal('fetch', async () => new Response(rampModel));
    const assets = await loadLevelAssets(new THREE.MeshBasicMaterial());

    /** +1 when the tall side of the mesh faces increasing columns. */
    const tallSide = (type: BlockType): number => {
      let offset = 0;
      for (const part of assets.builders.get(type)!({ ...CELL, type })) {
        if (!('geometry' in part)) continue;
        const positions = part.geometry.getAttribute('position').clone();
        positions.applyMatrix4(part.matrix);
        for (let i = 0; i < positions.count; i += 1) {
          if (positions.getY(i) <= CELL.size * 0.65) continue;
          offset += Math.atan2(positions.getZ(i), positions.getX(i)) - COLUMN_ANGLE / 2;
        }
      }
      return Math.sign(offset);
    };

    expect(tallSide(BlockType.RAMP_UP_RIGHT)).toBe(1);
    expect(tallSide(BlockType.RAMP_UP_LEFT)).toBe(-1);
    assets.dispose();
  });
});
