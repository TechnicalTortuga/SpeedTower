import platformUrl from '../assets/models/onewayplatform.obj?url';
import type { CustomBlockBuilder } from './layer';
import { createCellModelBuilder, loadModelGeometries, type ModelGeometrySet } from './model';

/** Loads the one-way platform OBJ once. */
export function loadPlatformGeometries(): ReturnType<typeof loadModelGeometries> {
  return loadModelGeometries(platformUrl);
}

/** Builds platforms whose top surface lines up with the cell top. */
export function createPlatformBuilder(model: ModelGeometrySet): CustomBlockBuilder {
  return createCellModelBuilder(model, { verticalAnchor: 'top' });
}
