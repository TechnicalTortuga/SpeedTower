/** Shared scene tuning values. */
export const DEFAULT_SEED = 1337;

/** Nominal voxel edge length: used for block width, depth and height. */
export const BLOCK_SIZE = 0.75;

/**
 * Diameter at the centre of the block shell. Chosen so one turn is 20 whole blocks.
 * This drives the generator width and the core radius.
 */
export const DIAMETER = 15 / Math.PI;
export const CORE_RADIUS = DIAMETER / 2 - BLOCK_SIZE / 2;
export const CORE_HEIGHT = 12;

/** Arc subdivisions per block, so wedge surfaces follow the ring instead of cutting corners. */
export const ARC_SEGMENTS = 2;

/** Small radial lift for custom cubes so they do not fight with solid outer faces. */
export const SURFACE_OFFSET = 0.01;

/** Chunk limits and vertical layout. Circumference comes from DIAMETER. */
export const MAX_CHUNKS = 10;
export const ACTIVE_CHUNKS = 10;
export const CHUNK_HEIGHT = 96;
export const LAYER_COUNT = 1;
