import spikeUrl from '../assets/models/spike.obj?url';
import type { CustomBlockBuilder } from './layer';
import { createCellModelBuilder, loadModelGeometries } from './model';

/** Loads the hazard spike OBJ once. */
export function loadSpikeGeometries(): ReturnType<typeof loadModelGeometries> {
  return loadModelGeometries(spikeUrl);
}

/** Builds hazard spikes that fill one block cell and face outward. */
export function createSpikeBuilder(
  geometries: Parameters<typeof createCellModelBuilder>[0]
): CustomBlockBuilder {
  return createCellModelBuilder(geometries);
}
