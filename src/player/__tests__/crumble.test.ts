import { describe, expect, it } from 'vitest';
import { LevelWorld } from '../collision';
import { LevelSession } from '../../run/level_session';
import { VoxelStage } from '../../world/stage';
import { BlockType } from '../../world/block_types';
import type { TickInput } from '../input';

const IDLE: TickInput = {move:0,climb:0,jumpPressed:false,jumpHeld:false,sprint:false,useFirstSlot:false,useSecondSlot:false};
function stage(): VoxelStage {
  const stage = new VoxelStage(0,24,12,2);
  stage.setVoxel(2,1,1,BlockType.CRUMBLE_PLATFORM);
  stage.addEntity(BlockType.PORTAL_START,2,2,1);
  return stage;
}

describe('crumbling block lifecycle', () => {
  it('keeps collision stable while shaking, then reports exactly one collapse', () => {
    const world = new LevelWorld(stage()), key = world.key(2,1);
    expect(world.crumbleProgress(key)).toBeNull();
    world.stepOn({cx:2,cy:1});
    expect(world.update(.1)).toEqual([]);
    expect(world.crumbleProgress(key)).toBeCloseTo(1/3);
    expect(world.blockAt(2,1)).toBe(BlockType.CRUMBLE_PLATFORM);
    world.stepOn({cx:2,cy:1});
    expect(world.update(.2)).toEqual([{cx:2,cy:1}]);
    expect(world.blockAt(2,1)).toBe(BlockType.AIR);
    expect(world.update(1)).toEqual([]);
    world.reset();
    expect(world.crumbleProgress(key)).toBeNull();
    expect(world.blockAt(2,1)).toBe(BlockType.CRUMBLE_PLATFORM);
  });
  it('emits a dust event when standing on a block causes its actual collapse', () => {
    const session = new LevelSession(1,stage());
    const events = Array.from({length:50},()=>session.tick(IDLE)).flat();
    expect(events.filter(event=>event.type==='crumble')).toEqual([{type:'crumble',cx:2,cy:1}]);
    expect(session.player.y).toBeLessThan(2);
  });
});
