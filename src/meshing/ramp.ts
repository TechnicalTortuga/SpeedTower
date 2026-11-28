import rampUrl from '../assets/models/ramp.obj?url';
import type { CustomBlockBuilder } from './layer';
import { createCellModelBuilder, loadModelGeometries, type ModelGeometrySet } from './model';

/** Loads the ramp OBJ once. */
export function loadRampGeometries(): ReturnType<typeof loadModelGeometries> {
  return loadModelGeometries(rampUrl);
}

/** Builds a ramp that fills one block cell; mirrored flips it for the left variant. */
export function createRampBuilder(model: ModelGeometrySet, mirrored = false): CustomBlockBuilder {
  return createCellModelBuilder(model, {
    mirrorX: mirrored,
    rotationYOffset: Math.PI / 2,
  });
}
