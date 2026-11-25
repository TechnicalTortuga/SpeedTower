import './style.css';
import { createBlockMaterial, updateSharedUniforms } from './lighting/shaders';
import { Layer } from './meshing/layer';
import { createScene } from './rendering/scene';
import { BLOCK_SIZE, DEFAULT_SEED } from './shared/constants';
import { chunkTo2DGrid, generateStage } from './world/generator';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const stage = generateStage(DEFAULT_SEED);
const grid = chunkTo2DGrid(stage, 1);
const blockMaterial = createBlockMaterial();
const layer = new Layer({
  circumference: stage.width * BLOCK_SIZE,
  grid,
  material: blockMaterial,
});

const view = createScene(container, {
  coreRadius: layer.innerRadius,
  coreHeight: stage.height * BLOCK_SIZE,
  onFrame: updateSharedUniforms,
});
view.scene.add(layer.mesh);
view.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    layer.dispose();
    blockMaterial.dispose();
    view.dispose();
  });
}
