/** Shared scene tuning values. */
export const DEFAULT_SEED = 13327;

/** Circumference of the shell in world units; the generator width derives from this. */
export const CIRCUMFERENCE = 10000;

/** Nominal voxel edge length: used for block width, depth and height. */
export const BLOCK_SIZE = 200;

/** Rows in the generator; physical tower height is rows × BLOCK_SIZE. */
export const CHUNK_HEIGHT = 50;

/** Arc subdivisions per block, so wedge surfaces follow the ring instead of cutting corners. */
export const ARC_SEGMENTS = 2;

/** Number of stacked stage layers. */
export const LAYER_COUNT = 2;
