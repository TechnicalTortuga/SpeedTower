import ladderUrl from '../assets/models/ladder.obj?url';
import type { CustomBlockBuilder } from './layer';
import { createCellModelBuilder, loadModelGeometries, type ModelGeometrySet } from './model';

/** Loads the ladder OBJ once. */
export function loadLadderGeometries(): ReturnType<typeof loadModelGeometries> {
  return loadModelGeometries(ladderUrl);
}

/** Builds a ladder that spans the full cell height so stacked ladders connect. */
export function createLadderBuilder(model: ModelGeometrySet): CustomBlockBuilder {
  return createCellModelBuilder(model, { fillCellHeight: true });
}
