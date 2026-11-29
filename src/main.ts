import './style.css';
import { createBlockMaterial, updateSharedUniforms } from './lighting/shaders';
import { KeyboardInput } from './player/input';
import { KeyBindings } from './player/keybindings';
import { loadLevelAssets, materialSamples } from './rendering/level_view';
import { createScene } from './rendering/scene';
import { Game } from './run/game';
import { GhostStorage } from './run/ghost_storage';
import { LevelLoader } from './run/level_loader';
import { RunStorage } from './run/storage';
import { BLOCK_SIZE, CHUNK_HEIGHT, CIRCUMFERENCE, DEFAULT_SEED } from './shared/constants';
import { DebugHud } from './ui/debug_hud';
import { getCoreDimensions } from './world/generator';
import { VoxelStage } from './world/stage';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const columns = Math.max(1, Math.round(CIRCUMFERENCE / BLOCK_SIZE));
// Every level has the same footprint, so one core serves them all.
const core = getCoreDimensions(new VoxelStage(0, columns, CHUNK_HEIGHT), BLOCK_SIZE);
const blockMaterial = createBlockMaterial();
const assets = await loadLevelAssets(blockMaterial);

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
const bindings = new KeyBindings(browserStorage());
const input = new KeyboardInput(bindings);
const view = createScene(container, {
  coreRadius: core.radius,
  coreHeight: core.height,
  onFrame: (elapsed, camera) => {
    game?.frame(performance.now() / 1000, camera);
    updateSharedUniforms(elapsed, camera);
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
game = new Game({
  scene: view.scene,
  assets,
  loader: new LevelLoader(columns, CHUNK_HEIGHT),
  input,
  bindings,
  storage: new RunStorage(browserStorage()),
  ghosts: new GhostStorage(browserStorage()),
  uiRoot: document.body,
});
debugHud = new DebugHud(document.body);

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
game.startRun(DEFAULT_SEED);
view.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('blur', suspend);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    detachInput();
    game?.dispose();
    debugHud?.dispose();
    assets.dispose();
    blockMaterial.dispose();
    view.dispose();
  });
}
