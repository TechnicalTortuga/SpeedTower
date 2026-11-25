import * as THREE from 'three';
import './style.css';
import { createBlockMaterial, updateSharedUniforms } from './lighting/shaders';
import { Layer } from './meshing/layer';
import { createScene } from './rendering/scene';
import {
  ACTIVE_CHUNKS,
  BLOCK_SIZE,
  CHUNK_HEIGHT,
  CHUNK_WIDTH,
  DEFAULT_SEED,
  MAX_CHUNKS,
} from './shared/constants';
import { chunkTo2DGrid, generateStage } from './world/generator';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const chunkCount = Math.min(Math.max(ACTIVE_CHUNKS, 1), MAX_CHUNKS);
const stage = generateStage(DEFAULT_SEED, {
  width: CHUNK_WIDTH * chunkCount,
  height: CHUNK_HEIGHT,
});
const grid = chunkTo2DGrid(stage, 1);
const blockMaterial = createBlockMaterial();
const layers: Layer[] = [];
const layerGroup = new THREE.Group();
layerGroup.name = 'Stage layers';

for (let chunk = 0; chunk < chunkCount; chunk += 1) {
  const layer = new Layer({
    circumference: stage.width * BLOCK_SIZE,
    grid,
    columnOffset: chunk * CHUNK_WIDTH,
    columnSpan: CHUNK_WIDTH,
    material: blockMaterial,
  });
  layers.push(layer);
  layerGroup.add(layer.mesh);
}

const firstLayer = layers[0];
if (!firstLayer) throw new Error('No chunks were created.');

const view = createScene(container, {
  coreRadius: firstLayer.innerRadius,
  coreHeight: stage.height * BLOCK_SIZE,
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
