import {
  ceilingLimit,
  hasLadderUnderFeet,
  hasWallBeside,
  ladderColumn,
  moveHorizontal,
  supportBelow,
  type LevelWorld,
} from './collision';
import * as tuning from './tuning';

export type Direction = -1 | 0 | 1;

export interface MoveInput {
  /** Along increasing (+1) or decreasing (-1) columns. */
  move: Direction;
  /**
   * Up (+1) or down (-1) a ladder. Down also drops through one-way platforms and
   * speeds up a fall.
   */
  climb: Direction;
  jumpPressed: boolean;
  /** Releasing jump while rising shortens the jump. */
  jumpHeld: boolean;
  sprint: boolean;
  slidePressed?: boolean;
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
  /** Side of the wall most recently within reach while airborne. */
  wallSide: Direction;
  /** Rendering flags only; neither changes the collision shape. */
  wallSliding: boolean;
  slidePose: boolean;
  slideRemaining: number;
  slideVelocity: number;
  coyoteTime: number;
  wallTime: number;
  jumpBuffer: number;
  ladderDelay: number;
  /** True while a jump can still be cut short. */
  jumping: boolean;
  /** Time left before steering returns after a wall jump. */
  wallLock: number;
  /** Side of the latest wall jump; that wall is ignored while steering is locked. */
  jumpedWallSide: Direction;
  /** Set by a jump or launch so a held down key cannot cancel it until released. */
  diveLocked: boolean;
  /** Well-timed jumps made in a row, and the direction they are heading. */
  hops: number;
  hopDirection: Direction;
  /** Time since landing, while on the ground. */
  groundTime: number;
  /** Time since jump was last pressed, and whether that press followed a pause. */
  pressAge: number;
  cleanPress: boolean;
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
    wallSliding: false,
    slidePose: false,
    slideRemaining: 0,
    slideVelocity: 0,
    coyoteTime: 0,
    wallTime: 0,
    jumpBuffer: 0,
    ladderDelay: 0,
    jumping: false,
    wallLock: 0,
    jumpedWallSide: 0,
    diveLocked: false,
    hops: 0,
    hopDirection: 0,
    // Standing at the spawn is not a fresh landing.
    groundTime: 1,
    pressAge: 1,
    cleanPress: false,
  };
}

/** Throws the player upward, as a bounce pad or shield recoil does. */
export function launch(player: PlayerState, speed: number): void {
  player.vy = Math.max(player.vy, speed);
  player.grounded = false;
  player.climbing = false;
  player.coyoteTime = 0;
  player.jumping = false;
  player.diveLocked = true;
  player.wallSliding=false;player.slidePose=false;
  player.slideRemaining=0;player.slideVelocity=0;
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

/** Notes any wall in jumping reach and returns the side being touched, if any. */
function updateWallContact(player: PlayerState, input: MoveInput, world: LevelWorld): Direction {
  if (player.grounded || player.climbing) {
    player.wallTime = 0;
    return 0;
  }
  const within = (side: -1 | 1, reach: number): boolean =>
    hasWallBeside(world, player.x, player.y, side, reach);
  // Prefer the side being pushed toward when walls are on both sides.
  const first = input.move === 0 ? player.facing : input.move;
  for (const side of [first, -first as -1 | 1]) {
    // A second press while still leaving a wall must not jump from it again.
    if (player.wallLock > 0 && side === player.jumpedWallSide) continue;
    if (!within(side, tuning.WALL_JUMP_REACH)) continue;
    player.wallSide = side;
    player.wallTime = tuning.WALL_COYOTE_SECONDS;
    return within(side, tuning.WALL_TOUCH_REACH) ? side : 0;
  }
  return 0;
}

/** Extends the hop chain for a well-timed jump off the ground, or ends it. */
function countHop(player: PlayerState, input: MoveInput): void {
  const timed =
    player.grounded &&
    player.cleanPress &&
    input.move !== 0 &&
    player.groundTime <= tuning.HOP_LATE_SECONDS &&
    player.pressAge - player.groundTime <= tuning.HOP_EARLY_SECONDS;
  player.hops = timed ? Math.min(tuning.MAX_HOPS, player.hops + 1) : 0;
  player.hopDirection = input.move;
}

function tryJump(player: PlayerState, input: MoveInput, modifiers: MoveModifiers): void {
  if (player.jumpBuffer <= 0) return;

  if (player.climbing || player.grounded || player.coyoteTime > 0) {
    countHop(player, input);
    if (player.climbing) player.ladderDelay = tuning.LADDER_REGRAB_SECONDS;
    player.vy = modifiers.jumpSpeed;
  } else if (player.wallTime > 0 && player.wallSide !== 0) {
    player.vy = modifiers.wallJumpSpeed;
    player.vx = -player.wallSide * tuning.WALL_JUMP_OUT_SPEED;
    player.facing = -player.wallSide as -1 | 1;
    player.wallTime = 0;
    player.wallLock = tuning.WALL_JUMP_LOCK_SECONDS;
    player.jumpedWallSide = player.wallSide;
    player.hops = 0;
  } else {
    return;
  }

  player.jumping = true;
  player.diveLocked = true;
  player.jumpBuffer = 0;
  player.coyoteTime = 0;
  player.grounded = false;
  player.climbing = false;
  player.slideRemaining = 0;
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
  if (result.blocked) {
    player.vx = 0;
    player.hops = 0;
    player.slideRemaining = 0;
    player.slideVelocity = 0;
  }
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
  const diving = dropping && !player.grounded && !player.diveLocked;
  let limit = tuning.MAX_FALL_SPEED;
  if (diving) limit = tuning.MAX_FAST_FALL_SPEED;
  else if (sliding) limit = tuning.WALL_SLIDE_SPEED;
  const speed = diving ? Math.min(player.vy, -tuning.FAST_FALL_SPEED) : player.vy;
  const before = Math.max(speed, -limit);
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
  player.slideRemaining = Math.max(0, player.slideRemaining - seconds);
  if (!player.grounded || player.climbing || input.climb > 0) player.slideRemaining = 0;
  player.jumpBuffer = input.jumpPressed
    ? tuning.JUMP_BUFFER_SECONDS
    : Math.max(0, player.jumpBuffer - seconds);
  player.ladderDelay = Math.max(0, player.ladderDelay - seconds);
  player.wallTime = Math.max(0, player.wallTime - seconds);
  player.wallLock = Math.max(0, player.wallLock - seconds);
  if (input.move !== 0) player.facing = input.move;
  if (input.climb >= 0) player.diveLocked = false;
  player.pressAge += seconds;
  if (input.jumpPressed) {
    player.cleanPress = player.pressAge >= tuning.HOP_PRESS_GAP_SECONDS;
    player.pressAge = 0;
  }

  updateLadderGrip(player, input, world);
  if (player.grounded || player.climbing) player.wallLock = 0;
  const wall = updateWallContact(player, input, world);

  // Stopping, turning, climbing or staying on the ground ends a hop chain.
  const lingering = player.grounded && player.groundTime > tuning.HOP_LATE_SECONDS;
  if (input.move !== player.hopDirection || player.climbing || lingering) player.hops = 0;

  if (player.wallLock === 0) {
    const multiplier = Math.max(
      modifiers.speedMultiplier,
      input.sprint ? tuning.SPRINT_MULTIPLIER : 1
    );
    const speed =
      tuning.RUN_SPEED * multiplier * (1 + player.hops * tuning.HOP_SPEED_BONUS);
    if (input.slidePressed && player.slideRemaining === 0 && player.grounded && !player.climbing &&
        !input.jumpPressed && (input.move !== 0 || Math.abs(player.vx) > .2)) {
      const direction = input.move || Math.sign(player.vx);
      player.slideVelocity = direction * Math.min(tuning.MAX_RUN_SPEED,
        Math.max(Math.abs(player.vx), speed * tuning.SLIDE_SPEED_MULTIPLIER));
      player.slideRemaining = tuning.SLIDE_SECONDS;
      player.hops = 0;
    }
    if (player.slideRemaining > 0) {
      player.vx = player.slideVelocity * (.35 + .65 * player.slideRemaining / tuning.SLIDE_SECONDS);
      player.facing = Math.sign(player.slideVelocity) as -1 | 1;
    } else player.vx = input.move * Math.min(speed, tuning.MAX_RUN_SPEED);
  }

  tryJump(player, input, modifiers);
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
  const wasGrounded = player.grounded;

  if (player.climbing && ladderColumn(world, player.x, player.y) === null) {
    player.climbing = false;
    player.vy = 0;
  }

  player.wallSliding=false;
  if (player.climbing) {
    moveClimbing(player, world, seconds);
  } else {
    const sliding = wall !== 0 && input.move === wall && player.vy < 0;
    moveFalling(player, world, seconds, sliding, input.climb < 0);
    player.wallSliding=sliding&&!player.grounded&&player.vy<0;
  }
  if (!player.grounded || player.climbing) player.slideRemaining = 0;
  player.slidePose=player.grounded&&player.slideRemaining>0&&Math.abs(player.vx)>.2;
  if (player.vy <= 0) player.jumping = false;
  player.groundTime = player.grounded && wasGrounded ? player.groundTime + seconds : 0;

  player.coyoteTime = player.grounded
    ? tuning.COYOTE_SECONDS
    : Math.max(0, player.coyoteTime - seconds);
}
