import type { MoveModifiers } from '../player/controller';
import { JUMP_SPEED, launchSpeed, WALL_JUMP_UP_SPEED } from '../player/tuning';
import { PRNG } from '../world/prng';

export type BoostKind = 'speed' | 'jump';
export type ChestLoot = BoostKind | 'shield';
export type HazardResult = 'ignored' | 'absorbed' | 'lethal';

const LOOT: readonly ChestLoot[] = ['speed', 'jump', 'shield'];

export const BOOST_SECONDS = 5;
const SPEED_MULTIPLIER = 1.75;
const BOOSTED_JUMP_SPEED = launchSpeed(6);
const BOOSTED_WALL_JUMP_SPEED = launchSpeed(4.5);
/** Invincibility after the shield breaks. */
const SHIELD_GRACE_SECONDS = 3;
const EPSILON = 1e-6;

/** The same chest in the same seed always holds the same item. */
export function chestLoot(seed: number, x: number, y: number): ChestLoot {
  const mixed = (seed ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b)) >>> 0;
  return LOOT[new PRNG(mixed).nextInt(0, LOOT.length - 1)]!;
}

/** Two boost slots, the timed effects they start, and the one-use shield. */
export class BoostInventory {
  readonly slots: [BoostKind | null, BoostKind | null] = [null, null];
  shield = false;
  private graceTime = 0;
  private readonly active: Record<BoostKind, number> = { speed: 0, jump: 0 };

  /** Takes an item, or returns false when there is no room for it. */
  collect(loot: ChestLoot): boolean {
    if (loot === 'shield') {
      if (this.shield) return false;
      this.shield = true;
      return true;
    }
    const slot = this.slots.indexOf(null);
    if (slot < 0) return false;
    this.slots[slot] = loot;
    return true;
  }

  /** Uses a slot. The charge is kept when that effect is already running. */
  activate(slot: 0 | 1): BoostKind | null {
    const kind = this.slots[slot];
    if (!kind || this.active[kind] > 0) return null;
    this.slots[slot] = null;
    this.active[kind] = BOOST_SECONDS;
    return kind;
  }

  remaining(kind: BoostKind): number {
    return this.active[kind];
  }

  /** Seconds of invincibility left from a broken shield. */
  get invincibleSeconds(): number {
    return this.graceTime;
  }

  hitHazard(): HazardResult {
    if (this.graceTime > 0) return 'ignored';
    if (!this.shield) return 'lethal';
    this.shield = false;
    this.graceTime = SHIELD_GRACE_SECONDS;
    return 'absorbed';
  }

  tick(seconds: number): void {
    const run = (time: number): number => (time - seconds > EPSILON ? time - seconds : 0);
    this.active.speed = run(this.active.speed);
    this.active.jump = run(this.active.jump);
    this.graceTime = run(this.graceTime);
  }

  modifiers(): MoveModifiers {
    const jumping = this.active.jump > 0;
    return {
      speedMultiplier: this.active.speed > 0 ? SPEED_MULTIPLIER : 1,
      jumpSpeed: jumping ? BOOSTED_JUMP_SPEED : JUMP_SPEED,
      wallJumpSpeed: jumping ? BOOSTED_WALL_JUMP_SPEED : WALL_JUMP_UP_SPEED,
    };
  }

  reset(): void {
    this.slots.fill(null);
    this.shield = false;
    this.graceTime = 0;
    this.active.speed = 0;
    this.active.jump = 0;
  }
}
