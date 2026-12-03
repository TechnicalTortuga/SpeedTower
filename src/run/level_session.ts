import { BoostInventory, chestLoot, type BoostKind, type ChestLoot } from '../boosts/inventory';
import { cellsIn, LevelWorld } from '../player/collision';
import { createPlayer, launch, stepPlayer, type PlayerState } from '../player/controller';
import type { TickInput } from '../player/input';
import {
  launchSpeed,
  PAD_SPEED,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  TICK_SECONDS,
} from '../player/tuning';
import { BlockType } from '../world/block_types';
import type { VoxelStage } from '../world/stage';
import { EndlessWorld } from '../player/endless_world';

/** Upward kick that carries the player off a hazard when the shield breaks. */
const SHIELD_RECOIL_SPEED = launchSpeed(1.7);
/** Spikes are narrower and shorter than their cell. */
const SPIKE_INSET = 0.15;
const SPIKE_HEIGHT = 0.6;

export type LevelEvent =
  | { type: 'chest'; loot: ChestLoot }
  | { type: 'chestFull'; loot: ChestLoot }
  | { type: 'boost'; kind: BoostKind }
  | { type: 'boostRejected' }
  | { type: 'shieldBroken' }
  | { type: 'crumble'; cx: number; cy: number }
  | { type: 'death' }
  | { type: 'complete' };

/** Raised when a stage lacks data needed to play it. */
export class LevelDataError extends Error {
  override readonly name = 'LevelDataError';
}

/** One attempt at one level: the player, their boosts and the consumed blocks. */
export class LevelSession {
  readonly world: LevelWorld;
  readonly boosts = new BoostInventory();
  player: PlayerState;
  private readonly spawn: { x: number; y: number };
  /** Triggers the player is inside; each fires once per entry. */
  private inside = new Set<number>();

  constructor(
    readonly seed: number,
    stage: VoxelStage,
    world?:LevelWorld,
    private readonly movingHazard?: (player:PlayerState)=>boolean
  ) {
    const start = stage.entities.find((entity) => entity.type === BlockType.PORTAL_START);
    if (!start) throw new LevelDataError(`Seed ${seed} has no start portal.`);
    this.spawn = { x: start.x + 0.5, y: start.y };
    this.world = world??new LevelWorld(stage);
    this.player = createPlayer(this.spawn.x, this.spawn.y);
  }

  reset(): void {
    this.world.reset();
    this.boosts.reset();
    this.inside.clear();
    this.player = createPlayer(this.spawn.x, this.spawn.y);
  }

  tick(input: TickInput): LevelEvent[] {
    const events: LevelEvent[] = [];
    this.boosts.tick(TICK_SECONDS);

    for (const [slot, used] of [input.useFirstSlot, input.useSecondSlot].entries()) {
      if (!used) continue;
      const kind = this.boosts.activate(slot as 0 | 1);
      events.push(kind ? { type: 'boost', kind } : { type: 'boostRejected' });
    }

    for (const cell of this.world.update(TICK_SECONDS)) events.push({ type: 'crumble', ...cell });
    stepPlayer(this.player, input, this.world, this.boosts.modifiers());
    this.applyTriggers(events);
    return events;
  }

  private applyTriggers(events: LevelEvent[]): void {
    const { x, y } = this.player;
    const left = x - PLAYER_WIDTH / 2;
    const right = x + PLAYER_WIDTH / 2;
    const entered = new Set<number>();
    let complete = false;
    let hazard = this.movingHazard?.(this.player)??false;

    for (const cell of cellsIn(left, right, y, y + PLAYER_HEIGHT)) {
      const { cx, cy } = cell;
      const type = this.world.blockAt(cx, cy);
      const key = this.world.key(cx, cy);

      if (type === BlockType.HAZARD_SPIKE) {
        hazard ||=
          right > cx + SPIKE_INSET &&
          left < cx + 1 - SPIKE_INSET &&
          y < cy + SPIKE_HEIGHT;
      } else if (type === BlockType.PORTAL_EXIT) {
        complete = true;
      } else if (type === BlockType.CHEST) {
        entered.add(key);
        if (this.inside.has(key)) continue;
        const location=this.world instanceof EndlessWorld?this.world.lootLocation(cy):{seed:this.seed,y:cy};
        const loot = chestLoot(location.seed, this.world.stage.wrapX(cx), location.y);
        if (this.boosts.collect(loot)) {
          this.world.remove(cx, cy);
          events.push({ type: 'chest', loot });
        } else {
          events.push({ type: 'chestFull', loot });
        }
      } else if (type === BlockType.BOUNCE_PAD) {
        // A pad fires when the player's centre is over it and the feet are in its cell.
        if (cx !== Math.floor(x) || cy !== Math.floor(y + 0.01)) continue;
        entered.add(key);
        if (!this.inside.has(key)) launch(this.player, PAD_SPEED);
      }
    }
    this.inside = entered;

    if (hazard) {
      const result = this.boosts.hitHazard();
      if (result === 'lethal') {
        events.push({ type: 'death' });
        return;
      }
      if (result === 'absorbed') {
        launch(this.player, SHIELD_RECOIL_SPEED);
        events.push({ type: 'shieldBroken' });
      }
    }
    if (complete) events.push({ type: 'complete' });
  }
}
