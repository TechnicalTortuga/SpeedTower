/**
 * Movement tuning in block units and seconds. Starting values come from
 * docs/preproduction/01-game-design.md; src/world/reachability.ts assumes them.
 */
export const TICK_SECONDS = 1 / 120;

export const PLAYER_WIDTH = 0.7;
export const PLAYER_HEIGHT = 1.6;

export const RUN_SPEED = 6;
export const AIR_ACCELERATION = 18;
export const GRAVITY = 24;
export const MAX_FALL_SPEED = 24;
export const JUMP_SPEED = 10;
/** Launch speed of a bounce pad. */
export const PAD_SPEED = 14;
/** Faster than running, so ladders are the quick way up. */
export const CLIMB_SPEED = 10;

export const COYOTE_SECONDS = 0.1;
export const JUMP_BUFFER_SECONDS = 0.12;
/** Delay before a ladder can be grabbed again after jumping off it. */
export const LADDER_REGRAB_SECONDS = 0.15;

export const WALL_SLIDE_SPEED = 3;
export const WALL_JUMP_UP_SPEED = 10;
export const WALL_JUMP_OUT_SPEED = 7;

/** Largest rise a single step may follow up a ramp; a ramp's tall side is a wall. */
export const MAX_RAMP_LIFT = 0.3;
/** Distance a grounded player stays attached to ground that falls away. */
export const GROUND_SNAP = 0.25;
