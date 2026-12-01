import { describe, expect, it } from 'vitest';
import { generateStage } from '../../world/generator';
import { movesToExit } from '../../world/reachability';
import { endlessSection, swingPose, swingHits } from '../../world/endless_sections';
import { BlockType } from '../../world/block_types';
import { EndlessWorld } from '../../player/endless_world';
import { LevelSession } from '../level_session';
import { nextSeed } from '../seeds';
import { RunStorage } from '../storage';
import { lavaHeight } from '../modes';
import { TICK_SECONDS } from '../../player/tuning';

describe('continuous endless sections',()=>{
  it('preserves generator reachability and lets the real controller cross a seam with no teleport',()=>{
    const seed=13327, raw=generateStage(seed,{width:50,height:72});
    const first=endlessSection(raw,seed,null,'classic');
    const next=endlessSection(generateStage(nextSeed(seed),{width:50,height:72}),nextSeed(seed),first.exitX,'classic');
    expect(movesToExit(first.stage)).not.toBeNull();
    expect(movesToExit(next.stage)).not.toBeNull();
    expect(first.stage.voxels.includes(BlockType.PORTAL_EXIT)).toBe(false);
    expect(next.stage.voxels.includes(BlockType.PORTAL_START)).toBe(false);
    const world=new EndlessWorld(first.stage,seed);world.add(1,next.stage,nextSeed(seed));
    const summit=raw.entities.find(e=>e.type===BlockType.PORTAL_EXIT)!;
    const session=new LevelSession(seed,first.stage,world);
    session.player.x=summit.x+.5;session.player.y=summit.y;
    session.boosts.collect('shield');
    const initial=session.player.y;
    for(let i=0;i<Math.round(6/TICK_SECONDS);i++){
      const events=session.tick({move:0,climb:1,jumpHeld:false,jumpPressed:false,sprint:false,useFirstSlot:false,useSecondSlot:false});
      expect(events.some(e=>e.type==='complete')).toBe(false);
    }
    expect(session.player.y).toBeGreaterThan(72);
    expect(session.player.y).toBeGreaterThan(initial);
    expect(session.boosts.shield).toBe(true);
    expect(world.blockAt(first.exitX,72)).toBe(BlockType.VINES);
    world.evictBefore(1);
    expect(world.blockAt(first.exitX,71)).toBe(BlockType.AIR);
  },15000);
  it('adds deterministic swinging hazards with a matching collision pose, while keeping the lava route reachable',()=>{
    const seed=13327,raw=generateStage(seed,{width:50,height:72});
    const lava=endlessSection(raw,seed,null,'lava');
    expect(movesToExit(lava.stage)).not.toBeNull();
    expect(lava.hazards.length).toBeGreaterThan(0);
    expect(lava.hazards).toEqual(endlessSection(raw,seed,null,'lava').hazards);
    const hazard=lava.hazards[0]!,pose=swingPose(hazard,1.1);
    expect(swingHits(hazard,1.1,pose.x,pose.y-.8,50)).toBe(true);
    expect(swingHits(hazard,1.1,pose.x+8,pose.y-.8,50)).toBe(false);
    expect(swingPose(hazard,1.1)).not.toEqual(swingPose(hazard,0));
    expect(lavaHeight(0)).toBe(-3);
    expect(lavaHeight(1000)).toBeCloseTo(-2.25);
    expect(lavaHeight(5000)).toBeCloseTo(.75);
    expect(lavaHeight(5500)).toBeGreaterThan(1);
  },15000);
  it('persists independent peak heights without changing finite records',()=>{
    let saved:string|null=null;
    const store={getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value;}};
    const scores=new RunStorage(store);
    scores.recordTime({seed:123,milliseconds:55,paused:false});
    expect(scores.recordHeight('classic',42.8,123)).toBe(true);
    expect(scores.recordHeight('classic',39,123)).toBe(false);
    scores.recordHeight('lava',17,456);scores.recordHeight('synthwave',66,789);
    const loaded=new RunStorage(store);
    expect(loaded.bestHeight('classic')).toBe(42);
    expect(loaded.bestHeight('lava')).toBe(17);
    expect(loaded.bestHeight('synthwave')).toBe(66);
    expect(loaded.bestTimes(123).clean).toBe(55);
  });
});
