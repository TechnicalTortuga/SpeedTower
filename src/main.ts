import * as THREE from 'three';
import './style.css';
import { createBlockMaterial, updateSharedUniforms } from './lighting/shaders';
import { createLadderBuilder, loadLadderGeometries } from './meshing/ladder';
import { Layer, type CustomBlockBuilder } from './meshing/layer';
import { createPlatformBuilder, loadPlatformGeometries } from './meshing/platform';
import { createRampBuilder, loadRampGeometries } from './meshing/ramp';
import { createSpikeBuilder, loadSpikeGeometries } from './meshing/spike';
import { createScene } from './rendering/scene';
import {
  BLOCK_SIZE,
  CHUNK_HEIGHT,
  CIRCUMFERENCE,
  DEFAULT_SEED,
} from './shared/constants';
import { BlockType } from './world/block_types';
import { chunkTo2DGrid, generateStage, getCoreDimensions } from './world/generator';
import { printLevelPreview } from './world/visualizer';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const totalColumns = Math.max(1, Math.round(CIRCUMFERENCE / BLOCK_SIZE));
const stage = generateStage(DEFAULT_SEED, {
  width: totalColumns,
  height: CHUNK_HEIGHT,
});
const grid = chunkTo2DGrid(stage, 1);
printLevelPreview(grid, 'SpeedTower stage');
const core = getCoreDimensions(stage, BLOCK_SIZE);
const blockMaterial = createBlockMaterial();
const [spikeModel, rampModel, platformModel, ladderModel] = await Promise.all([
  loadSpikeGeometries(),
  loadRampGeometries(),
  loadPlatformGeometries(),
  loadLadderGeometries(),
]);
const customBuilders = new Map<BlockType, CustomBlockBuilder>([
  [BlockType.HAZARD_SPIKE, createSpikeBuilder(spikeModel)],
  [BlockType.RAMP_UP_RIGHT, createRampBuilder(rampModel)],
  [BlockType.RAMP_UP_LEFT, createRampBuilder(rampModel, true)],
  [BlockType.ONE_WAY_PLATFORM, createPlatformBuilder(platformModel)],
  [BlockType.VINES, createLadderBuilder(ladderModel)],
]);
const layers: Layer[] = [];
const layerGroup = new THREE.Group();
layerGroup.name = 'Stage layers';

// Ten chunks for the current test view; column spans derive from the ring itself.
const chunkCount = 10;
const baseSpan = Math.floor(totalColumns / chunkCount);
const extraColumns = totalColumns % chunkCount;
let columnOffset = 0;

for (let chunk = 0; chunk < chunkCount; chunk += 1) {
  const columnSpan = baseSpan + (chunk < extraColumns ? 1 : 0);
  const layer = new Layer({
    circumference: CIRCUMFERENCE,
    grid,
    columnOffset,
    columnSpan,
    customBuilders,
    material: blockMaterial,
  });
  layers.push(layer);
  layerGroup.add(layer.mesh);
  columnOffset += columnSpan;
}

const view = createScene(container, {
  coreRadius: core.radius,
  coreHeight: core.height,
  cameraAzimuth: (columnOffset * Math.PI) / totalColumns,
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
