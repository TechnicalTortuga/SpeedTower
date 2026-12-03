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
import type { LevelSession } from '../level_session';
import type { EndlessTheme, RunMode } from '../modes';

const hud = vi.hoisted(() => ({ update: vi.fn(), setVisible: vi.fn() }));

// No DOM/WebGL is needed to exercise the real Game, LevelSession, tracker,
// ghost recorder and controller; presentation adapters alone are stubbed.
vi.mock('../../ui/hud', () => ({
  Hud: class { update(model: unknown) { hud.update(model); } setVisible(visible: boolean) { hud.setVisible(visible); } toast() {} dispose() {} },
  formatTime: (ms:number) => String(ms), formatDelta: (ms:number) => String(ms)
}));
vi.mock('../../ui/height_bar', () => ({
  HeightBar: class { update() {} updateEndless() {} setVisible() {} dispose() {} }, climbProgress: () => 0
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
    finish() {} buildStep() {} sync() {} updateTorchLights() {} deactivateTorchLights() {} dispose() { this.group.removeFromParent(); }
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
async function launch(mode:RunMode, best?: number, hazard = false, theme:EndlessTheme='classic', autoAdvance = false, finishCountdown = true) {
  const input = new KeyboardInput(new KeyBindings());
  const complete = vi.fn(), exit = vi.fn(), endlessComplete=vi.fn();
  const load = vi.fn(async (seed:number) => {
    const stage = makeStage();
    if (hazard) stage.setVoxel(4,1,1,BlockType.HAZARD_SPIKE);
    return { seed, stage, generationMs:0 };
  });
  const storage = new RunStorage(null);
  storage.setAutoAdvance(autoAdvance);
  if (best !== undefined) storage.recordTime({ seed:13327, milliseconds:best, paused:false });
  const audio = new GameAudio(null);
  const fanfare = vi.spyOn(audio, 'fanfare');
  const loader = {load, dispose: vi.fn()} as unknown as LevelLoader;
  const game = new Game({scene:new THREE.Scene(), assets:{} as LevelAssets, loader, input,
    bindings:new KeyBindings(), storage, ghosts:new GhostStorage(null),
    uiRoot:{} as HTMLElement, mode, theme,audio, onComplete:complete,onEndlessComplete:endlessComplete, onExit:exit});
  game.startRun(13327);
  await flush();
  const camera = new THREE.PerspectiveCamera();
  let time = 0;
  game.frame(time,camera);
  if (finishCountdown) for (let i=0;i<30;i++) { time+=.1; game.frame(time,camera); await flush(); }
  const walk = async (frames:number) => {
    input.press('KeyA');
    for(let i=0;i<frames;i++) { time+=.1; game.frame(time,camera); await flush(); }
  };
  const step=async(frames:number)=>{
    for(let i=0;i<frames;i++){time+=.1;game.frame(time,camera);await flush();}
  };
  return {game,input,complete,load,walk,fanfare,step,storage,endlessComplete};
}
beforeEach(() => { hud.update.mockClear(); hud.setVisible.mockClear(); vi.stubGlobal('document',{activeElement:null}); vi.stubGlobal('HTMLElement',class {}); });
afterEach(() => vi.unstubAllGlobals());

describe('app-to-run integration',()=>{
  it('freezes movement, clocks and lava through 3–2–1 and starts them on GO',async()=>{
    const {game,input,step}=await launch('endless',undefined,false,'lava',false,false);
    const height=game.altitude, lava=game.lavaLevel;
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'3'});
    input.press('KeyW');
    await step(10);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'2'});
    await step(10);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'1'});
    expect(game.runSeconds).toBe(0);
    expect(game.altitude).toBe(height);
    expect(game.lavaLevel).toBe(lava);
    await step(10);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'GO!'});
    expect(game.runSeconds).toBe(0);
    await step(1);
    expect(game.runSeconds).toBeGreaterThan(0);
    expect(game.lavaLevel).toBeGreaterThan(lava);
    expect(game.altitude).toBe(height);
    game.dispose();
  });
  it('holds the countdown while paused and resumes it without starting the clock',async()=>{
    const {game,input,step}=await launch('finite',undefined,false,'classic',false,false);
    await step(10);
    game.pause();
    await step(30);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'2'});
    expect(game.runSeconds).toBe(0);
    input.press('Escape');input.release('Escape');
    await step(20);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'GO!'});
    game.dispose();
  });
  it('holds only the timer in the center beyond GO, then reveals the corner details',async()=>{
    const {game,step}=await launch('finite',undefined,false,'classic',false,false);
    await step(30);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'GO!',timerCentered:true});
    await step(10);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({timerCentered:true});
    expect(hud.update.mock.lastCall?.[0].countdown).toBeUndefined();
    await step(10);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({timerCentered:false});
    game.dispose();
  });
  it('keeps gameplay hidden until the requested level has loaded and been built',async()=>{
    let resolve!: (level: { seed:number; stage:VoxelStage; generationMs:number }) => void;
    const load=vi.fn(()=>new Promise<{ seed:number; stage:VoxelStage; generationMs:number }>(done=>{resolve=done;}));
    const game=new Game({scene:new THREE.Scene(),assets:{} as LevelAssets,
      loader:{load,dispose:vi.fn()} as unknown as LevelLoader,input:new KeyboardInput(new KeyBindings()),
      bindings:new KeyBindings(),storage:new RunStorage(null),ghosts:new GhostStorage(null),uiRoot:{} as HTMLElement,
      mode:'finite',audio:new GameAudio(null),onExit:vi.fn(),onComplete:vi.fn()});
    game.startRun(13327);
    game.frame(0,new THREE.PerspectiveCamera());
    expect(game.loading).toBe(true);
    expect(game.ready).toBe(false);
    expect(hud.setVisible.mock.lastCall).toEqual([false]);
    resolve({seed:13327,stage:makeStage(),generationMs:0});
    await flush();
    game.frame(.1,new THREE.PerspectiveCamera());
    expect(game.ready).toBe(true);
    expect(game.loading).toBe(false);
    expect(hud.update.mock.lastCall?.[0]).toMatchObject({countdown:'3',seed:13327});
    game.dispose();
  });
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
  it('flows into the next seeded tower without a win screen when instant next tower is on',async()=>{
    const {game,complete,load,walk}=await launch('finite',undefined,false,'classic',true);
    await walk(2);
    expect(load.mock.calls[1]![0]).toBe(nextSeed(13327));
    for(let i=0;i<30&&game.seed===13327;i++)await walk(1);
    expect(complete).not.toHaveBeenCalled();
    expect(game.seed).toBe(nextSeed(13327));
    game.dispose();
  });
  it('does not preload or advance when instant next tower is off',async()=>{
    const {game,complete,load,walk}=await launch('finite');
    await walk(20);
    expect(load).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledTimes(1);
    game.dispose();
  });
  it('waits at the exit until every background mesh step is ready',async()=>{
    const {game,complete,walk,step}=await launch('finite',undefined,false,'classic',true);
    const upcoming=(game as unknown as {upcoming:{view:{ready:boolean;finish():void}}}).upcoming;
    upcoming.view.ready=false;
    const finish=vi.spyOn(upcoming.view,'finish');
    await walk(10);
    expect(game.seed).toBe(13327);
    expect(complete).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
    upcoming.view.ready=true;
    await step(1);
    expect(game.seed).toBe(nextSeed(13327));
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
  it('ends a lava run when the rising surface reaches the player and keeps the local best',async()=>{
    const {game,input,step,storage,endlessComplete,complete}=await launch('endless',undefined,false,'lava');
    input.press('KeyW');
    await step(60);
    input.release('KeyW');
    expect(endlessComplete).toHaveBeenCalledTimes(1);
    expect(endlessComplete.mock.calls[0]![0]).toMatchObject({theme:'lava',reason:'Caught by lava',height:1,best:1});
    expect(complete).not.toHaveBeenCalled();
    expect(storage.bestHeight('lava')).toBe(1);
    expect(storage.bestHeight('classic')).toBe(0);
    game.dispose();
  });
  it('starts rising immediately even if the player remains idle',async()=>{
    const {game,step,storage,endlessComplete,fanfare}=await launch('endless',undefined,false,'lava');
    const initial=game.lavaLevel;
    await step(10);
    expect(game.lavaLevel).toBeGreaterThan(initial+.5);
    expect(game.runSeconds).toBeGreaterThan(0);
    await step(50);
    expect(endlessComplete).toHaveBeenCalledTimes(1);
    expect(endlessComplete.mock.calls[0]![0]).toMatchObject({reason:'Caught by lava',newBest:false});
    expect(storage.bestHeight('lava')).toBe(0);
    expect(fanfare).toHaveBeenCalledWith('failure');
    game.dispose();
  });
  it('climbs multiple seamless sections with the same session, inventory and clock',async()=>{
    const {game,input,complete,load,step,storage}=await launch('endless');
    await step(6);
    // Position at the original summit to exercise continuous ladder motion, not a portal.
    const active=(game as unknown as {active:{session:LevelSession}}).active;
    const session=active.session;
    session.player.x=5.5;session.player.y=1;
    session.boosts.collect('shield');
    input.press('KeyW');
    await step(110);
    input.release('KeyW');
    expect((game as unknown as {active:{session:LevelSession}}).active.session).toBe(session);
    expect(session.boosts.shield).toBe(true);
    expect(complete).not.toHaveBeenCalled();
    expect(load.mock.calls.length).toBeGreaterThan(3);
    expect(load.mock.calls[1]![0]).toBe(nextSeed(13327));
    expect(game.altitude).toBeGreaterThan(24);
    expect(game.stageOffset).toBe(0);
    expect(game.sectionIndices.length).toBeLessThanOrEqual(5);
    expect(storage.bestHeight('classic')).toBeGreaterThan(24);
    expect(game.runSeconds).toBeGreaterThan(8);
    const peak=storage.bestHeight('classic');
    input.press('KeyR');input.release('KeyR');await step(2);
    expect(game.altitude).toBeLessThan(2);
    expect(storage.bestHeight('classic')).toBe(peak);
    game.dispose();
  });
});
