import * as THREE from 'three';
import './style.css';
import { createBlockMaterial, updateSharedUniforms } from './lighting/shaders';
import { Layer } from './meshing/layer';
import { createScene } from './rendering/scene';
import {
  ACTIVE_CHUNKS,
  BLOCK_SIZE,
  CHUNK_HEIGHT,
  CORE_RADIUS,
  DEFAULT_SEED,
  DIAMETER,
  MAX_CHUNKS,
} from './shared/constants';
import { chunkTo2DGrid, generateStage } from './world/generator';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const circumference = Math.PI * DIAMETER;
const totalColumns = Math.max(1, Math.round(circumference / BLOCK_SIZE));
const chunkCount = Math.min(Math.max(ACTIVE_CHUNKS, 1), MAX_CHUNKS, totalColumns);
const stage = generateStage(DEFAULT_SEED, {
  width: totalColumns,
  height: CHUNK_HEIGHT,
});
const grid = chunkTo2DGrid(stage, 1);
const blockMaterial = createBlockMaterial();
const layers: Layer[] = [];
const layerGroup = new THREE.Group();
layerGroup.name = 'Stage layers';

const baseSpan = Math.floor(totalColumns / chunkCount);
const extraColumns = totalColumns % chunkCount;
let columnOffset = 0;

for (let chunk = 0; chunk < chunkCount; chunk += 1) {
  const columnSpan = baseSpan + (chunk < extraColumns ? 1 : 0);
  const layer = new Layer({
    circumference,
    grid,
    columnOffset,
    columnSpan,
    material: blockMaterial,
  });
  layers.push(layer);
  layerGroup.add(layer.mesh);
  columnOffset += columnSpan;
}

const view = createScene(container, {
  coreRadius: CORE_RADIUS,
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
