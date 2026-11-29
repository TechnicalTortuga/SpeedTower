/**
 * Proves generated towers can be finished with the real controller and no boosts, by
 * searching over short scripted inputs from the start portal to the exit portal.
 */
import { describe, expect, it } from 'vitest';
import { LevelSession } from '../../run/level_session';
import { CHUNK_HEIGHT } from '../../shared/constants';
import { BlockType } from '../../world/block_types';
import { generateStage } from '../../world/generator';
import { VoxelStage } from '../../world/stage';
import type { Direction } from '../controller';

interface Phase {
  ticks: number;
  move?: Direction;
  climb?: Direction;
  jump?: boolean;
}

interface Script {
  phases: Phase[];
  /** Steps the jump button stays down after the jump starts. */
  holdTicks: number;
}

const SIDES = [-1, 1] as const;

function buildScripts(): Script[] {
  const scripts: Script[] = [];
  const add = (holdTicks: number, ...phases: Phase[]): void => {
    scripts.push({ phases, holdTicks });
  };
  for (const side of SIDES) {
    add(0, { ticks: 15, move: side });
    add(0, { ticks: 5, move: side });
    add(0, { ticks: 10, climb: side });
    add(0, { ticks: 18, climb: 1, move: side });
  }

  const runUps: Phase[] = [
    { ticks: 0 },
    ...SIDES.flatMap((move) => [4, 9].map((ticks) => ({ ticks, move }))),
  ];
  // Full jumps first, then short hops for tight spaces.
  for (const holdTicks of [120, 8]) {
    for (const runUp of runUps) {
      add(holdTicks, runUp, { ticks: 90, jump: true });
      for (const move of SIDES) {
        for (const delay of [0, 14, 28]) {
          for (const walk of [10, 20, 35, 60, 120]) {
            add(
              holdTicks,
              runUp,
              { ticks: delay, jump: true },
              { ticks: walk, move, jump: delay === 0 }
            );
          }
        }
      }
    }
  }
  return scripts;
}

const SCRIPTS = buildScripts();

function canFinish(stage: VoxelStage, seed: number): boolean {
  const session = new LevelSession(seed, stage);
  const start = { x: session.player.x, y: session.player.y };
  const open = [start];
  const key = (x: number, y: number): string =>
    `${stage.wrapX(Math.floor(x))},${Math.round(y * 2)}`;
  const seen = new Set([key(start.x, start.y)]);

  while (open.length > 0) {
    // Explore the highest position first.
    let best = 0;
    for (let i = 1; i < open.length; i += 1) if (open[i]!.y > open[best]!.y) best = i;
    const [from] = open.splice(best, 1);

    for (const script of SCRIPTS) {
      session.reset();
      Object.assign(session.player, from);
      let jumped = false;
      let sinceJump = 0;
      let dead = false;

      const step = (phase: Phase): boolean => {
        const jumpPressed = (phase.jump ?? false) && !jumped;
        jumped ||= jumpPressed;
        const jumpHeld = jumped && sinceJump < script.holdTicks;
        if (jumped) sinceJump += 1;
        const events = session.tick({
          move: phase.move ?? 0,
          climb: phase.climb ?? 0,
          jumpPressed,
          jumpHeld,
          sprint: false,
          useFirstSlot: false,
          useSecondSlot: false,
        });
        dead ||= events.some((event) => event.type === 'death' || event.type === 'shieldBroken');
        return events.some((event) => event.type === 'complete');
      };

      for (const phase of script.phases) {
        for (let tick = 0; tick < phase.ticks && !dead; tick += 1) {
          if (step(phase)) return true;
        }
      }
      // Let go and wait until the player comes to rest.
      const { player } = session;
      for (let tick = 0; tick < 240 && !dead; tick += 1) {
        if (step({ ticks: 1 })) return true;
        if (player.grounded || player.climbing) break;
      }
      if (dead || !(session.player.grounded || session.player.climbing)) continue;

      const { x, y } = session.player;
      const id = key(x, y);
      if (seen.has(id)) continue;
      seen.add(id);
      open.push({ x, y });
    }
  }
  return false;
}

/** Removes bounce pads and crumbling platforms, which the main route must not need. */
function withoutShortcuts(stage: VoxelStage): VoxelStage {
  for (const [index, type] of stage.voxels.entries()) {
    if (type === BlockType.BOUNCE_PAD || type === BlockType.CRUMBLE_PLATFORM) {
      stage.voxels[index] = BlockType.AIR;
    }
  }
  return stage;
}

describe('generated towers with the real controller', () => {
  it('rejects an exit that is out of reach', () => {
    const stage = new VoxelStage(0, 24, 12, 2);
    for (let x = 0; x < stage.width; x += 1) stage.setVoxel(x, 0, 1, BlockType.SOLID);
    stage.addEntity(BlockType.PORTAL_START, 2, 1, 1);
    stage.setVoxel(8, 8, 1, BlockType.PORTAL_EXIT);
    expect(canFinish(stage, 0)).toBe(false);
  }, 60_000);

  it('can all be finished without boosts or shortcuts', () => {
    const failed: number[] = [];
    for (let seed = 20; seed < 220; seed += 1) {
      const stage = withoutShortcuts(
        generateStage(seed, { width: 50, height: CHUNK_HEIGHT })
      );
      if (!canFinish(stage, seed)) failed.push(seed);
    }
    expect(failed).toEqual([]);
  }, 1_800_000);
});
