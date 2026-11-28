import {
  ceilingLimit,
  hasLadderUnderFeet,
  ladderColumn,
  moveHorizontal,
  supportBelow,
  touchesWall,
  type LevelWorld,
} from './collision';
import * as tuning from './tuning';

export type Direction = -1 | 0 | 1;

export interface MoveInput {
  /** Along increasing (+1) or decreasing (-1) columns. */
  move: Direction;
  /** Up (+1) or down (-1) a ladder; down also drops through one-way platforms. */
  climb: Direction;
  jumpPressed: boolean;
  /** Releasing jump while rising shortens the jump. */
  jumpHeld: boolean;
  sprint: boolean;
}

export interface MoveModifiers {
  speedMultiplier: number;
  jumpSpeed: number;
  wallJumpSpeed: number;
}

export const BASE_MODIFIERS: MoveModifiers = {
  speedMultiplier: 1,
  jumpSpeed: tuning.JUMP_SPEED,
  wallJumpSpeed: tuning.WALL_JUMP_UP_SPEED,
};

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: -1 | 1;
  grounded: boolean;
  climbing: boolean;
  /** Side of the wall touched most recently while airborne. */
  wallSide: Direction;
  coyoteTime: number;
  wallTime: number;
  jumpBuffer: number;
  ladderDelay: number;
  /** True while a jump can still be cut short. */
  jumping: boolean;
  /** Time left before steering returns after a wall jump. */
  wallLock: number;
  /** Wall side already jumped from since last landing or using the other side. */
  usedWallSide: Direction;
}

export function createPlayer(x: number, y: number): PlayerState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    climbing: false,
    wallSide: 0,
    coyoteTime: 0,
    wallTime: 0,
    jumpBuffer: 0,
    ladderDelay: 0,
    jumping: false,
    wallLock: 0,
    usedWallSide: 0,
  };
}

/** Throws the player upward, as a bounce pad or shield recoil does. */
export function launch(player: PlayerState, speed: number): void {
  player.vy = Math.max(player.vy, speed);
  player.grounded = false;
  player.climbing = false;
  player.coyoteTime = 0;
  player.jumping = false;
}

function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

function updateLadderGrip(player: PlayerState, input: MoveInput, world: LevelWorld): void {
  const column = ladderColumn(world, player.x, player.y);
  if (player.climbing) {
    const steppedOff = player.grounded && input.climb < 0;
    if (column === null || steppedOff) {
      player.climbing = false;
      player.vy = 0;
    }
    return;
  }
  if (column === null || input.climb === 0 || player.ladderDelay > 0) return;
  // Standing on the ground, "down" only grabs a ladder that continues below.
  if (input.climb < 0 && player.grounded && !hasLadderUnderFeet(world, player.x, player.y)) {
    return;
  }
  player.climbing = true;
  player.grounded = false;
  player.vy = 0;
}

function updateWallContact(player: PlayerState, input: MoveInput, world: LevelWorld): Direction {
  if (player.grounded || player.climbing) {
    player.wallTime = 0;
    return 0;
  }
  // Prefer the side being pushed toward when walls are on both sides.
  const first = input.move === 0 ? player.facing : input.move;
  for (const side of [first, -first as -1 | 1]) {
    if (touchesWall(world, player.x, player.y, side)) {
      player.wallSide = side;
      player.wallTime = tuning.COYOTE_SECONDS;
      return side;
    }
  }
  return 0;
}

function tryJump(player: PlayerState, modifiers: MoveModifiers): void {
  if (player.jumpBuffer <= 0) return;

  if (player.climbing || player.grounded || player.coyoteTime > 0) {
    if (player.climbing) player.ladderDelay = tuning.LADDER_REGRAB_SECONDS;
    player.vy = modifiers.jumpSpeed;
  } else if (
    player.wallTime > 0 &&
    player.wallSide !== 0 &&
    player.wallSide !== player.usedWallSide
  ) {
    player.vy = modifiers.wallJumpSpeed;
    player.vx = -player.wallSide * tuning.WALL_JUMP_OUT_SPEED;
    player.facing = -player.wallSide as -1 | 1;
    player.wallTime = 0;
    player.wallLock = tuning.WALL_JUMP_LOCK_SECONDS;
    player.usedWallSide = player.wallSide;
  } else {
    return;
  }

  player.jumping = true;
  player.jumpBuffer = 0;
  player.coyoteTime = 0;
  player.grounded = false;
  player.climbing = false;
}

function moveSideways(player: PlayerState, world: LevelWorld, seconds: number): void {
  const result = moveHorizontal(
    world,
    player.x,
    player.y,
    player.vx * seconds,
    player.grounded
  );
  player.x = result.x;
  player.y = result.y;
  if (result.blocked) player.vx = 0;
}

function moveClimbing(player: PlayerState, world: LevelWorld, seconds: number): void {
  const target = player.y + player.vy * seconds;

  if (player.vy > 0) {
    // Stop level with the top of the ladder.
    const top =
      ladderColumn(world, player.x, target) === null
        ? Math.max(player.y, Math.floor(target))
        : target;
    player.y = ceilingLimit(world, player.x, player.y, top);
    player.grounded = false;
    return;
  }

  const support = supportBelow(world, player.x, player.y, target, false);
  player.y = support ? support.y : target;
  player.grounded = support !== null;
}

function moveFalling(
  player: PlayerState,
  world: LevelWorld,
  seconds: number,
  sliding: boolean,
  dropping: boolean
): void {
  const limit = sliding ? tuning.WALL_SLIDE_SPEED : tuning.MAX_FALL_SPEED;
  const before = Math.max(player.vy, -limit);
  const after = Math.max(before - tuning.GRAVITY * seconds, -limit);
  const target = player.y + ((before + after) / 2) * seconds;
  player.vy = after;

  if (target > player.y) {
    const y = ceilingLimit(world, player.x, player.y, target);
    if (y < target) player.vy = 0;
    player.y = y;
    player.grounded = false;
    return;
  }

  let support = supportBelow(world, player.x, player.y, target, !dropping);
  if (!support && player.grounded) {
    // Stay attached while walking down a slope.
    const reach = player.y - tuning.GROUND_SNAP;
    support = supportBelow(world, player.x, player.y, reach, !dropping);
  }
  player.grounded = support !== null;
  if (!support) {
    player.y = target;
    return;
  }
  player.y = support.y;
  player.vy = 0;
  for (const cell of support.cells) world.stepOn(cell);
}

/** Advances the player by one fixed step. */
export function stepPlayer(
  player: PlayerState,
  input: MoveInput,
  world: LevelWorld,
  modifiers: MoveModifiers = BASE_MODIFIERS
): void {
  const seconds = tuning.TICK_SECONDS;
  player.jumpBuffer = input.jumpPressed
    ? tuning.JUMP_BUFFER_SECONDS
    : Math.max(0, player.jumpBuffer - seconds);
  player.ladderDelay = Math.max(0, player.ladderDelay - seconds);
  player.wallTime = Math.max(0, player.wallTime - seconds);
  player.wallLock = Math.max(0, player.wallLock - seconds);
  if (input.move !== 0) player.facing = input.move;

  updateLadderGrip(player, input, world);
  if (player.grounded || player.climbing) {
    player.wallLock = 0;
    player.usedWallSide = 0;
  }
  const wall = updateWallContact(player, input, world);

  if (player.wallLock === 0) {
    const multiplier = Math.max(
      modifiers.speedMultiplier,
      input.sprint ? tuning.SPRINT_MULTIPLIER : 1
    );
    player.vx = input.move * tuning.RUN_SPEED * multiplier;
  }

  tryJump(player, modifiers);
  if (player.jumping && !input.jumpHeld && player.vy > 0) {
    player.vy *= tuning.JUMP_RELEASE_FACTOR;
    player.jumping = false;
  }

  if (player.climbing) {
    player.vy = input.climb * tuning.CLIMB_SPEED;
    const column = ladderColumn(world, player.x, player.y);
    if (input.move === 0 && column !== null) {
      // Centre on the ladder so its neighbouring ledges do not snag the player.
      player.vx = (approach(player.x, column + 0.5, tuning.RUN_SPEED * seconds) - player.x) / seconds;
    }
  }

  moveSideways(player, world, seconds);

  if (player.climbing && ladderColumn(world, player.x, player.y) === null) {
    player.climbing = false;
    player.vy = 0;
  }

  if (player.climbing) {
    moveClimbing(player, world, seconds);
  } else {
    const sliding = wall !== 0 && input.move === wall && player.vy < 0;
    moveFalling(player, world, seconds, sliding, input.climb < 0);
  }
  if (player.vy <= 0) player.jumping = false;

  player.coyoteTime = player.grounded
    ? tuning.COYOTE_SECONDS
    : Math.max(0, player.coyoteTime - seconds);
}
