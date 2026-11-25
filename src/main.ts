import * as THREE from 'three';
import './style.css';
import { createBlockMaterial, updateSharedUniforms } from './lighting/shaders';
import { Layer } from './meshing/layer';
import { createScene } from './rendering/scene';
import {
  BLOCK_SIZE,
  CHUNK_HEIGHT,
  CHUNK_WIDTH,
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

// Temporary preview: render the first ten chunks while testing.
const previewChunks = 10;
const chunkCount = Math.ceil(totalColumns / CHUNK_WIDTH);
const renderedChunks = Math.min(previewChunks, chunkCount);
const previewColumns = Math.min(renderedChunks * CHUNK_WIDTH, totalColumns);
for (let chunk = 0; chunk < renderedChunks; chunk += 1) {
  const columnOffset = chunk * CHUNK_WIDTH;
  const layer = new Layer({
    circumference: CIRCUMFERENCE,
    grid,
    columnOffset,
    columnSpan: Math.min(CHUNK_WIDTH, totalColumns - columnOffset),
    material: blockMaterial,
  });
  layers.push(layer);
  layerGroup.add(layer.mesh);
}

const view = createScene(container, {
  coreRadius: core.radius,
  coreHeight: core.height,
  cameraAzimuth: (previewColumns * Math.PI) / totalColumns,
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
