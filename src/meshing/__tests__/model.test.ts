import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockType } from '../../world/block_types';
import type { BlockCell, ModelSpec } from '../layer';
import { createCellModelBuilder, loadModelGeometries } from '../model';

const TWO_OBJECT_OBJ = `o First
v 0 0 0
v 1 0 0
v 0 1 0
f 1 2 3
o Second
v 2 0 0
v 3 0 0
v 2 1 0
f 4 5 6
`;

const FLAT_OBJ = `o Platform
v -1 0 0
v 1 0 0
v 0 2 0
f 1 2 3
`;

const WIDE_OBJ = `o Ladder
v -2 0 0
v 2 0 0
v 0 1 0
f 1 2 3
`;

const cell: BlockCell = {
  column: 0,
  row: 0,
  type: BlockType.HAZARD_SPIKE,
  radius: 100,
  innerRadius: 90,
  outerRadius: 110,
  startAngle: 0,
  endAngle: Math.PI / 4,
  bottom: 0,
  top: 10,
  size: 10,
  color: 0xff0000,
};

describe('cell models', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps multiple OBJ meshes at their grouped offsets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(TWO_OBJECT_OBJ))
    );

    const model = await loadModelGeometries('two-object-test.obj');
    expect(model.geometries).toHaveLength(2);
    expect(model.bounds.getSize(new THREE.Vector3()).x).toBeCloseTo(3, 5);

    const firstCenter = model.geometries[0]!.boundingBox!.getCenter(new THREE.Vector3());
    const secondCenter = model.geometries[1]!.boundingBox!.getCenter(new THREE.Vector3());
    expect(firstCenter.distanceTo(secondCenter)).toBeGreaterThan(1);

    const specs = createCellModelBuilder(model)(cell) as ModelSpec[];
    expect(specs).toHaveLength(2);
    expect(specs[0]!.matrix.equals(specs[1]!.matrix)).toBe(true);
  });

  it('aligns the model top with the cell top', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(FLAT_OBJ))
    );

    const model = await loadModelGeometries('top-anchor-test.obj');
    const specs = createCellModelBuilder(model, { verticalAnchor: 'top' })(cell) as ModelSpec[];
    const bounds = new THREE.Box3();

    for (const spec of specs) {
      const geometry = spec.geometry.clone();
      geometry.applyMatrix4(spec.matrix);
      geometry.computeBoundingBox();
      if (geometry.boundingBox) bounds.union(geometry.boundingBox);
    }

    expect(bounds.max.y).toBeCloseTo(cell.top, 5);
    expect(bounds.min.y).toBeCloseTo(cell.top - cell.size, 5);
  });

  it('stretches vertical geometry to span the cell height', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(WIDE_OBJ))
    );

    const model = await loadModelGeometries('height-fit-test.obj');
    const modelSize = model.bounds.getSize(new THREE.Vector3());
    const spec = createCellModelBuilder(model, { fillCellHeight: true })(cell)[0] as ModelSpec;
    const bounds = new THREE.Box3();
    const geometry = spec.geometry.clone();
    geometry.applyMatrix4(spec.matrix);
    geometry.computeBoundingBox();
    if (geometry.boundingBox) bounds.union(geometry.boundingBox);

    expect(bounds.min.y).toBeCloseTo(cell.bottom, 5);
    expect(bounds.max.y).toBeCloseTo(cell.top, 5);
    expect(new THREE.Vector3().setFromMatrixColumn(spec.matrix, 0).length()).toBeCloseTo(
      cell.size / modelSize.x,
      5
    );
    expect(new THREE.Vector3().setFromMatrixColumn(spec.matrix, 1).length()).toBeCloseTo(
      cell.size / modelSize.y,
      5
    );
  });
});
