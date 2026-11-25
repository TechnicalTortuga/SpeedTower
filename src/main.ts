import * as THREE from 'three';
import './style.css';
import { createBlockMaterial, updateSharedUniforms } from './lighting/shaders';
import { Layer } from './meshing/layer';
import { createScene } from './rendering/scene';
import {
  BLOCK_SIZE,
  CHUNK_HEIGHT,
  CIRCUMFERENCE,
  DEFAULT_SEED,
} from './shared/constants';
import { chunkTo2DGrid, generateStage, getCoreDimensions } from './world/generator';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const totalColumns = Math.max(1, Math.round(CIRCUMFERENCE / BLOCK_SIZE));
const stage = generateStage(DEFAULT_SEED, {
  width: totalColumns,
  height: CHUNK_HEIGHT,
});
const grid = chunkTo2DGrid(stage, 1);
const core = getCoreDimensions(stage, BLOCK_SIZE);
const blockMaterial = createBlockMaterial();
const layers: Layer[] = [];
const layerGroup = new THREE.Group();
layerGroup.name = 'Stage layers';

// Temporary preview: show the first ten single-column chunks while testing.
const previewChunks = 10;
for (let column = 0; column < Math.min(previewChunks, totalColumns); column += 1) {
  const layer = new Layer({
    circumference: CIRCUMFERENCE,
    grid,
    columnOffset: column,
    columnSpan: 1,
    material: blockMaterial,
  });
  layers.push(layer);
  layerGroup.add(layer.mesh);
}

const view = createScene(container, {
  coreRadius: core.radius,
  coreHeight: core.height,
  onFrame: updateSharedUniforms,
});
view.scene.add(layerGroup);
view.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    for (const layer of layers) layer.dispose();
    blockMaterial.dispose();
    view.dispose();
  });
}
