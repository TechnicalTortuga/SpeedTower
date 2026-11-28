import spikeUrl from '../assets/models/spike.obj?url';
import type { CustomBlockBuilder } from './layer';
import { createCellModelBuilder, loadModelGeometries, type ModelGeometrySet } from './model';

/** Loads the hazard spike OBJ once. */
export function loadSpikeGeometries(): ReturnType<typeof loadModelGeometries> {
  return loadModelGeometries(spikeUrl);
}

/** Builds hazard spikes that fill one block cell and face outward. */
export function createSpikeBuilder(model: ModelGeometrySet): CustomBlockBuilder {
  return createCellModelBuilder(model);
}
