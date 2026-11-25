/** Shared scene tuning values. */
export const DEFAULT_SEED = 1337;

/** Circumference of the shell in world units; the generator width derives from this. */
export const CIRCUMFERENCE = 1000;

/** Nominal voxel edge length: used for block width, depth and height. */
export const BLOCK_SIZE = 10;

/** Rows in the generator; physical tower height is rows × BLOCK_SIZE. */
export const CHUNK_HEIGHT = 96;

/** Fallback core dimensions; main derives them from the generated layer. */
export const CORE_RADIUS = CIRCUMFERENCE / (2 * Math.PI) - BLOCK_SIZE / 2;
export const CORE_HEIGHT = CHUNK_HEIGHT * BLOCK_SIZE;

/** Arc subdivisions per block, so wedge surfaces follow the ring instead of cutting corners. */
export const ARC_SEGMENTS = 2;

/** Chunk cap and layer count. Chunk spans derive from circumference and block size. */
export const MAX_CHUNKS = 10;
export const ACTIVE_CHUNKS = 10;
export const LAYER_COUNT = 1;
