import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../game';
import { GameAudio } from '../audio';
import { GhostStorage } from '../ghost_storage';
import { RunStorage } from '../storage';
import { KeyBindings } from '../../player/keybindings';
import { KeyboardInput } from '../../player/input';
import type { LevelLoader } from '../level_loader';
import type { LevelAssets } from '../../rendering/level_view';
import { VoxelStage } from '../../world/stage';
import { BlockType } from '../../world/block_types';
import { nextSeed } from '../seeds';
import type { RunMode } from '../modes';

// No DOM/WebGL is needed to exercise the real Game, LevelSession, tracker,
// ghost recorder and controller; presentation adapters alone are stubbed.
vi.mock('../../ui/hud', () => ({
  Hud: class { showKeys() {} update() {} toast() {} dispose() {} },
  formatTime: (ms:number) => String(ms), formatDelta: (ms:number) => String(ms)
}));
vi.mock('../../ui/height_bar', () => ({
  HeightBar: class { update() {} dispose() {} }, climbProgress: () => 0
}));
vi.mock('../../ui/pause_menu', () => ({
  PauseMenu: class { hide() {} show() {} back() {return false;} dispose() {} }
}));
vi.mock('../../ui/controls_panel', () => ({ ControlsPanel: class {} }));
vi.mock('../../rendering/level_view', async importOriginal => {
  const original = await importOriginal<typeof import('../../rendering/level_view')>();
  const three = await import('three');
  return { ...original, LevelView: class {
    group = new three.Group(); ready = true;
    finish() {} buildStep() {} sync() {} updateTorchLights() {} dispose() { this.group.removeFromParent(); }
  }};
});

function makeStage(): VoxelStage {
  const stage = new VoxelStage(0, 24, 12, 2);
  for(let x=0;x<stage.width;x++) stage.setVoxel(x,0,1,BlockType.SOLID);
  stage.setVoxel(2,1,1,BlockType.PORTAL_START); stage.addEntity(BlockType.PORTAL_START,2,1,1);
  stage.setVoxel(5,1,1,BlockType.PORTAL_EXIT); stage.addEntity(BlockType.PORTAL_EXIT,5,1,1);
  return stage;
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
async function launch(mode:RunMode, best?: number, hazard = false) {
  const input = new KeyboardInput(new KeyBindings());
  const complete = vi.fn(), exit = vi.fn();
  const load = vi.fn(async (seed:number) => {
    const stage = makeStage();
    if (hazard) stage.setVoxel(4,1,1,BlockType.HAZARD_SPIKE);
    return { seed, stage, generationMs:0 };
  });
  const storage = new RunStorage(null);
  if (best !== undefined) storage.recordTime({ seed:13327, milliseconds:best, paused:false });
  const audio = new GameAudio(null);
  const fanfare = vi.spyOn(audio, 'fanfare');
  const loader = {load, dispose: vi.fn()} as unknown as LevelLoader;
  const game = new Game({scene:new THREE.Scene(), assets:{} as LevelAssets, loader, input,
    bindings:new KeyBindings(), storage, ghosts:new GhostStorage(null),
    uiRoot:{} as HTMLElement, mode, audio, onComplete:complete, onExit:exit});
  game.startRun(13327);
  await flush();
  const camera = new THREE.PerspectiveCamera();
  let time = 0;
  game.frame(time,camera);
  const walk = async (frames:number) => {
    input.press('KeyA');
    for(let i=0;i<frames;i++) { time+=.1; game.frame(time,camera); await flush(); }
  };
  return {game,input,complete,load,walk,fanfare};
}
beforeEach(() => { vi.stubGlobal('document',{activeElement:null}); vi.stubGlobal('HTMLElement',class {}); });
afterEach(() => vi.unstubAllGlobals());

describe('app-to-run integration',()=>{
  it('resets, completes a finite seed once, and does not request another stage',async()=>{
    const {game,input,complete,load,walk,fanfare}=await launch('finite');
    await walk(2);
    input.press('KeyR'); input.release('KeyR');
    await walk(20);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0]![1]).toBe(13327);
    expect(load).toHaveBeenCalledTimes(1);
    expect(fanfare.mock.calls).toEqual([['record']]);
    game.dispose();
  });
  it('plays ordinary success when a seed record is not beaten',async()=>{
    const {game,complete,walk,fanfare}=await launch('finite',0);
    await walk(20);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(fanfare.mock.calls).toEqual([['success']]);
    game.dispose();
  });
  it('plays failure on a real spike collision rather than on voluntary reset',async()=>{
    const {game,input,complete,walk,fanfare}=await launch('finite',undefined,true);
    input.press('KeyR'); input.release('KeyR');
    await walk(1);
    expect(fanfare).not.toHaveBeenCalled();
    await walk(8);
    expect(complete).not.toHaveBeenCalled();
    expect(fanfare).toHaveBeenCalledWith('failure');
    game.dispose();
  });
  it('continues through multiple portals in endless mode without a finite result',async()=>{
    const {game,complete,load,walk}=await launch('endless');
    await walk(24);
    expect(complete).not.toHaveBeenCalled();
    expect(load.mock.calls.length).toBeGreaterThan(3);
    expect(load.mock.calls[1]![0]).toBe(nextSeed(13327));
    expect(game.altitude).toBeGreaterThan(24);
    expect(game.stageOffset).toBeGreaterThanOrEqual(24);
    game.dispose();
  });
});
