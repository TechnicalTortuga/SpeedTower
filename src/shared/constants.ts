/** Shared scene tuning values. */
export const DEFAULT_SEED = 1337;

/** Circumference of the shell in world units; the generator width derives from this. */
export const CIRCUMFERENCE = 1000;

/** Nominal voxel edge length: used for block width, depth and height. */
export const BLOCK_SIZE = 10;

/** Columns per generated chunk; the total chunk count derives from circumference. */
export const CHUNK_WIDTH = 10;

/** Rows in the generator; physical tower height is rows × BLOCK_SIZE. */
export const CHUNK_HEIGHT = 96;

/** Arc subdivisions per block, so wedge surfaces follow the ring instead of cutting corners. */
export const ARC_SEGMENTS = 2;

/** Number of stacked stage layers. */
export const LAYER_COUNT = 1;
