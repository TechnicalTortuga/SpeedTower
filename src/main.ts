import './style.css';
import { createBlockMaterial, setSynthwaveBlocks, updateSharedUniforms } from './lighting/shaders';
import { KeyboardInput } from './player/input';
import { KeyBindings } from './player/keybindings';
import { loadLevelAssets, materialSamples } from './rendering/level_view';
import { createScene } from './rendering/scene';
import { Game } from './run/game';
import { GameAudio } from './run/audio';
import { AppMenu } from './ui/app_menu';
import { isSynthwaveSeed, type RunSpec } from './run/modes';
import { SynthwaveEnvironment } from './lighting/synthwave';
import { setSynthwavePulse } from './lighting/neon_pulse';
import { HeightSky } from './lighting/sky';
import { Landscape } from './lighting/landscape';
import { TitleScene } from './rendering/title_scene';
import { loadPlayerAtlas } from './rendering/sprite_animation';
import { clearTorchLights } from './lighting/shaders';
import { preloadLocalArt } from './lighting/pixel_materials';
import { GhostStorage } from './run/ghost_storage';
import { LevelLoader } from './run/level_loader';
import { RunStorage } from './run/storage';
import { BLOCK_SIZE, CHUNK_HEIGHT, CIRCUMFERENCE } from './shared/constants';
import { DebugHud } from './ui/debug_hud';
import { getCoreDimensions } from './world/generator';
import { VoxelStage } from './world/stage';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const columns = Math.max(1, Math.round(CIRCUMFERENCE / BLOCK_SIZE));
// Every level has the same footprint, so one core serves them all.
const core = getCoreDimensions(new VoxelStage(0, columns, CHUNK_HEIGHT), BLOCK_SIZE);
await preloadLocalArt();
const blockMaterial = createBlockMaterial();
const [assets,playerAtlas] = await Promise.all([loadLevelAssets(blockMaterial),loadPlayerAtlas()]);

/** Access to localStorage itself can throw when the browser blocks storage. */
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let game: Game | null = null;
let debugHud: DebugHud | null = null;
let sky: HeightSky | null = null;
let landscape: Landscape | null = null;
let title: TitleScene | null = null;
let synthwave: SynthwaveEnvironment | null = null;
let synthwaveActive=false;
const bindings = new KeyBindings(browserStorage());
const input = new KeyboardInput(bindings);
const view = createScene(container, {
  coreRadius: core.radius,
  coreHeight: core.height,
  onFrame: (elapsed, camera) => {
    if(game){
      game.frame(performance.now()/1000,camera);
      const seed=game.seed;
      if(seed!==null){
        const themed=isSynthwaveSeed(seed);
        if(themed!==synthwaveActive)audio.music(themed?'neon':'tower');
        applyTheme(themed,game.altitude);
      }
      if(synthwaveActive){
        setSynthwavePulse(audio.neonPulse);
        synthwave?.update(camera,game.altitude,game.stageOffset);
      }
      else { sky?.update(camera,game.altitude); landscape?.update(game.altitude,game.stageOffset,elapsed); }
      updateSharedUniforms(elapsed,camera);
    } else if(title){
      title.update(elapsed);
      updateSharedUniforms(elapsed,title.camera);
    }
  },
  onRendered: (renderMs) => {
    const running = game;
    if (!running) return;
    if (input.takePress('F3')) debugHud?.toggle();
    debugHud?.frame(
      performance.now(),
      { simulationMs: running.simulationMs, renderMs },
      () => {
        const { render, memory, programs } = view.renderer.info;
        return {
          renderer: {
            drawCalls: render.calls,
            triangles: render.triangles,
            geometries: memory.geometries,
            programs: programs?.length ?? 0,
          },
          game: running.metrics(),
        };
      }
    );
  },
});

const detachInput = input.attach(window);
sky = new HeightSky(view.scene);
landscape = new Landscape(view.scene,core.radius);
synthwave = new SynthwaveEnvironment(view.scene);
function applyTheme(active:boolean, altitude=0):void {
  if(synthwaveActive===active)return;
  synthwaveActive=active;
  setSynthwavePulse(0);
  sky?.setVisible(!active);
  if(landscape)landscape.group.visible=!active;
  synthwave?.setActive(active,altitude);
  view.setSynthwave(active);setSynthwaveBlocks(active);
}
title = new TitleScene(core.radius,core.height);
view.setPresentation(title);
const audio = new GameAudio(browserStorage());
// The title theme may need a trusted gesture before the browser permits playback.
const unlockAudio = (): void => audio.unlock();
window.addEventListener('pointerdown', unlockAudio, { capture: true });
window.addEventListener('keydown', unlockAudio, { capture: true });
audio.music('menu');
const storage = new RunStorage(browserStorage());
const ghosts = new GhostStorage(browserStorage());
function closeRun(): void {
  game?.dispose(); game = null;clearTorchLights();
  debugHud?.dispose(); debugHud = null;
  input.clear();
  applyTheme(false);
  if(title)view.setPresentation(title);
}
function start(spec: RunSpec): void {
  closeRun(); menu.hide();
  audio.music(isSynthwaveSeed(spec.seed)?'neon':'tower');
  audio.stopFanfare();
  view.setPresentation(null);
  applyTheme(isSynthwaveSeed(spec.seed));
  game = new Game({ scene: view.scene, assets, playerAtlas, loader: new LevelLoader(columns, CHUNK_HEIGHT), input, bindings, storage, ghosts, uiRoot: document.body, mode: spec.mode, audio,
    onExit: () => { audio.music('menu'); audio.stopFanfare(); closeRun(); menu.home(); },
    onComplete: (milliseconds, seed) => { audio.music('menu'); closeRun(); menu.results(spec, milliseconds, seed); }
  });
  debugHud = new DebugHud(document.body);
  game.startRun(spec.seed);
}
const menu = new AppMenu(document.body, audio, start);

/** Keys released while the page is unfocused never report it, so drop them and pause. */
const suspend = (): void => {
  input.clear();
  game?.pause();
};
const onVisibilityChange = (): void => {
  if (document.hidden) suspend();
};
window.addEventListener('blur', suspend);
document.addEventListener('visibilitychange', onVisibilityChange);

view.renderer.compile(materialSamples(assets), view.camera, view.scene);
view.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('blur', suspend);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pointerdown', unlockAudio, true);
    window.removeEventListener('keydown', unlockAudio, true);
    detachInput();
    closeRun();
    menu.dispose(); audio.dispose(); sky?.dispose(); landscape?.dispose(); synthwave?.dispose(); title?.dispose();
    playerAtlas.dispose();assets.dispose();
    blockMaterial.dispose();
    view.dispose();
  });
}
