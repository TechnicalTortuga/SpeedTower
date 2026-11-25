/** Shared scene tuning values. More layer/chunk values join this file later. */
export const CORE_RADIUS = 1.5;
export const CORE_HEIGHT = 12;
export const DEFAULT_SEED = 1337;

/** Nominal voxel edge length; Layer may adjust it slightly to fit a circumference. */
export const BLOCK_SIZE = 0.75;

/** Arc subdivisions per block, so wedge surfaces follow the ring instead of cutting corners. */
export const ARC_SEGMENTS = 2;

/** Small radial lift for custom squares so they do not fight with solid outer faces. */
export const SURFACE_OFFSET = 0.01;

/** Chunk limits and layout. Circumference grows with the active chunk count. */
export const MAX_CHUNKS = 10;
export const ACTIVE_CHUNKS = 10;
export const CHUNK_WIDTH = 2;
export const CHUNK_HEIGHT = 96;
export const LAYER_COUNT = 1;
