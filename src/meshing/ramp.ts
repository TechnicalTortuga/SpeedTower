import rampUrl from '../assets/models/ramp.obj?url';
import type { CustomBlockBuilder } from './layer';
import { createCellModelBuilder, loadModelGeometries } from './model';

/** Loads the ramp OBJ once. */
export function loadRampGeometries(): ReturnType<typeof loadModelGeometries> {
  return loadModelGeometries(rampUrl);
}

/** Builds a ramp that fills one block cell; mirrored flips it for the left variant. */
export function createRampBuilder(
  geometries: Parameters<typeof createCellModelBuilder>[0],
  mirrored = false
): CustomBlockBuilder {
  return createCellModelBuilder(geometries, {
    mirrorX: mirrored,
    rotationYOffset: Math.PI / 2,
  });
}
