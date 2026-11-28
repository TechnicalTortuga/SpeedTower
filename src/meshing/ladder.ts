import ladderUrl from '../assets/models/ladder.obj?url';
import type { CustomBlockBuilder } from './layer';
import { createCellModelBuilder, loadModelGeometries, type ModelGeometrySet } from './model';

/** Loads the ladder OBJ once. */
export function loadLadderGeometries(): ReturnType<typeof loadModelGeometries> {
  return loadModelGeometries(ladderUrl);
}

/** Builds a ladder that fills one cell, sits on its floor and faces outward. */
export function createLadderBuilder(model: ModelGeometrySet): CustomBlockBuilder {
  return createCellModelBuilder(model);
}
