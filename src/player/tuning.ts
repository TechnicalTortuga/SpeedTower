/**
 * Movement tuning in block units and seconds. Jumps are higher than the limits the
 * generator assumes in src/world/reachability.ts; run climbability.test.ts after
 * changing these to confirm generated towers can still be finished.
 */
export const TICK_SECONDS = 1 / 120;

export const PLAYER_WIDTH = 0.7;
export const PLAYER_HEIGHT = 1.6;

/** Ground and air speed; the player reaches it instantly in both. */
export const RUN_SPEED = 8;
/** Run speed multiplier while sprinting. A speed boost replaces it rather than adding. */
export const SPRINT_MULTIPLIER = 1.33;
export const GRAVITY = 45;
export const MAX_FALL_SPEED = 32;

/** Upward speed that peaks at the given height. */
export const launchSpeed = (height: number): number => Math.sqrt(2 * GRAVITY * height);

export const JUMP_SPEED = launchSpeed(3.125);
/** Share of the upward speed kept when jump is released early. */
export const JUMP_RELEASE_FACTOR = 0.45;
/** Launch speed of a bounce pad. */
export const PAD_SPEED = launchSpeed(7.5);
/** Faster than running, so ladders are the quick way up. */
export const CLIMB_SPEED = 14;

export const COYOTE_SECONDS = 0.1;
export const JUMP_BUFFER_SECONDS = 0.12;
/** Delay before a ladder can be grabbed again after jumping off it. */
export const LADDER_REGRAB_SECONDS = 0.15;

export const WALL_SLIDE_SPEED = 3;
export const WALL_JUMP_UP_SPEED = 14.5;
export const WALL_JUMP_OUT_SPEED = 8;
/** Time a wall jump carries the player outward before steering returns. */
export const WALL_JUMP_LOCK_SECONDS = 0.12;

/** Largest rise a single step may follow up a ramp; a ramp's tall side is a wall. */
export const MAX_RAMP_LIFT = 0.3;
/** Distance a grounded player stays attached to ground that falls away. */
export const GROUND_SNAP = 0.25;
