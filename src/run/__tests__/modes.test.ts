import { describe, expect, it } from 'vitest';
import { CAMPAIGN_SEEDS, SYNTHWAVE_SEED, isSynthwaveSeed, climbAltitude, runEnds } from '../modes';
import { nextSeed } from '../seeds';
import { RunTracker } from '../run_tracker';
import { generateStage } from '../../world/generator';
import { BlockType } from '../../world/block_types';
import { movesToExit } from '../../world/reachability';
import { createPlayer } from '../../player/controller';
import { movementEffect } from '../../rendering/particles';
import { spriteFrame } from '../../rendering/player_view';
import { pixelTile } from '../../lighting/pixel_materials';
import * as THREE from 'three';

describe('run modes', () => {
  it('uses the visual theme only for the designated seed', () => {
    expect(isSynthwaveSeed(SYNTHWAVE_SEED)).toBe(true);
    for (const {seed} of CAMPAIGN_SEEDS) if(seed!==SYNTHWAVE_SEED) expect(isSynthwaveSeed(seed)).toBe(false);
    expect(isSynthwaveSeed(nextSeed(SYNTHWAVE_SEED))).toBe(false);
  });
  it('ends a finite climb, allows practice loop and continues endless', () => {
    expect(runEnds('finite', false)).toBe(true);
    expect(runEnds('finite', true)).toBe(false);
    expect(runEnds('endless', false)).toBe(false);
  });
  it('chains reproducible stages and keeps cumulative altitude', () => {
    const tracker = new RunTracker();
    tracker.startRun(13327);
    for (let i=0;i<12;i++) {
      const seed = nextSeed(tracker.seed);
      tracker.beginNextLevel(seed);
      expect(tracker.seed).toBe(seed);
      expect(climbAltitude(tracker.level, 3, 72)).toBe((i+1)*72+3);
    }
    tracker.resetLevel();
    expect(tracker.level).toBe(13);
    tracker.startRun(13327);
    expect(climbAltitude(tracker.level, 3, 72)).toBe(3);
  });
  it.each(CAMPAIGN_SEEDS)('selectable seed $seed has a reachable ending', ({seed}) => {
    const stage = generateStage(seed, { width: 50, height: 72 });
    expect(stage.entities.some(e => e.type===BlockType.PORTAL_EXIT)).toBe(true);
    expect(movesToExit(stage)).not.toBeNull();
  }, 15000);
});
describe('visual transitions', () => {
  it('emits once on takeoff, landing and wall kick, not held movement', () => {
    const ground=createPlayer(1,2);
    const rise={...ground, grounded:false, vy:5};
    expect(movementEffect(ground,rise)).toBe('jump');
    expect(movementEffect(rise,rise)).toBeNull();
    expect(movementEffect(rise,ground)).toBe('land');
    expect(movementEffect(rise,{...rise, wallLock:.15})).toBe('wall');
  });
  it('distinguishes climbing, rising, falling and running from authoritative fields',()=>{
    const p={x:1,y:1,facing:1 as const,shield:false,speedBoost:false,jumpBoost:false};
    expect(spriteFrame({...p,grounded:true,vx:2})).toBe('run');
    expect(spriteFrame({...p,grounded:false,vy:2})).toBe('rise');
    expect(spriteFrame({...p,grounded:false,vy:-2})).toBe('fall');
    expect(spriteFrame({...p,grounded:false,vy:-2,wallSide:1,wallSliding:true})).toBe('wall');
    expect(spriteFrame({...p,climbing:true})).toBe('climb');
    expect(spriteFrame({})).toBe('idle');
  });
  it('uses small, repeatable nearest-filter placeholder materials',()=>{
    const tile=pixelTile('stone');
    expect(tile.image.width).toBe(32);
    expect(tile.wrapS).toBe(THREE.RepeatWrapping);
    expect(tile.magFilter).toBe(THREE.NearestFilter);
    tile.dispose();
  });
});
