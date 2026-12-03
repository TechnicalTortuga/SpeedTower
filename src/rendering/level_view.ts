import * as THREE from 'three';
import { pixelTile } from '../lighting/pixel_materials';
import { JumpPadEffect } from '../lighting/effects';
import { PortalEffect } from '../lighting/portal';
import { TorchAssets, TorchField } from '../lighting/torch_lights';
import { loadLadderGeometries, createLadderBuilder } from '../meshing/ladder';
import { Layer, type BlockGrid, type CustomBlockBuilder } from '../meshing/layer';
import { createCellModelBuilder } from '../meshing/model';
import { createPlatformBuilder, loadPlatformGeometries } from '../meshing/platform';
import { createRampBuilder, loadRampGeometries } from '../meshing/ramp';
import { createSpikeBuilder, loadSpikeGeometries } from '../meshing/spike';
import { BLOCK_SIZE, CIRCUMFERENCE } from '../shared/constants';
import { BlockType } from '../world/block_types';
import { chunkTo2DGrid } from '../world/generator';
import type { VoxelStage } from '../world/stage';

/** Static mesh pieces per level; one is built per frame while preparing ahead. */
const CHUNK_COUNT = 10;

/** World position of a point given in block units, offset outward from the block centres. */
export function towerPosition(
  x: number,
  y: number,
  columns: number,
  outward = 0,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const angle = (x / columns) * 2 * Math.PI;
  const radius = CIRCUMFERENCE / (2 * Math.PI) + outward * BLOCK_SIZE;
  return target.set(Math.cos(angle) * radius, y * BLOCK_SIZE, Math.sin(angle) * radius);
}

/** Rotation about Y that points an object's local +Z away from the tower. */
export function towerFacing(x: number, columns: number): number {
  return Math.PI / 2 - (x / columns) * 2 * Math.PI;
}

/** Resources shared by every level, created once. */
export interface LevelAssets {
  builders: ReadonlyMap<BlockType, CustomBlockBuilder>;
  blockMaterial: THREE.Material;
  crumbleMaterial: THREE.Material;
  chest: { geometry: THREE.BufferGeometry; material: THREE.Material };
  pad: { geometry: THREE.BufferGeometry; material: THREE.Material };
  padEffect: JumpPadEffect;
  torchAssets:TorchAssets;
  portalEffect: PortalEffect;
  dispose(): void;
}

export async function loadLevelAssets(blockMaterial: THREE.Material): Promise<LevelAssets> {
  const [spike, ramp, platform, ladder] = await Promise.all([
    loadSpikeGeometries(),
    loadRampGeometries(),
    loadPlatformGeometries(),
    loadLadderGeometries(),
  ]);
  const ladderBuilder = createLadderBuilder(ladder);
  const builders = new Map<BlockType, CustomBlockBuilder>([
    [BlockType.HAZARD_SPIKE, createSpikeBuilder(spike)],
    [BlockType.RAMP_UP_RIGHT, createRampBuilder(ramp)],
    // The ramp slopes along the model's depth axis, so the opposite direction needs a
    // half turn; mirroring X leaves it unchanged.
    [BlockType.RAMP_UP_LEFT, createCellModelBuilder(ramp, { rotationYOffset: -Math.PI / 2 })],
    [BlockType.ONE_WAY_PLATFORM, createPlatformBuilder(platform)],
    [BlockType.VINES, (cell) => ladderBuilder(cell).map(part => ({ ...part, color: 0xc9a36b }))],
  ]);

  const metal = pixelTile('metal'), boost = pixelTile('boost'), crumbling = pixelTile('stone');
  const glow = (color: number, map?: THREE.Texture): THREE.Material =>
    new THREE.MeshStandardMaterial({ color, map, emissive: color, emissiveIntensity: 0.3 });
  const crumbleMaterial = new THREE.MeshStandardMaterial({
    map: crumbling,
    color: 0xc98a45,
    vertexColors: true,
    roughness: 0.95,
  });
  const chest = {
    geometry: new THREE.BoxGeometry(0.7 * BLOCK_SIZE, 0.55 * BLOCK_SIZE, 0.6 * BLOCK_SIZE),
    material: glow(0xffc21a, metal),
  };
  const pad = {
    geometry: new THREE.BoxGeometry(0.9 * BLOCK_SIZE, 0.25 * BLOCK_SIZE, 0.9 * BLOCK_SIZE),
    material: glow(0x2ee66b, boost),
  };
  const padEffect=new JumpPadEffect();
  const torchAssets=new TorchAssets();
  const portalEffect = new PortalEffect();

  return {
    builders,
    blockMaterial,
    crumbleMaterial,
    chest,
    pad,
    padEffect,
    torchAssets,
    portalEffect,
    dispose() {
      padEffect.dispose();torchAssets.dispose();portalEffect.dispose();
      for (const resource of [
        metal, boost, crumbling,
        crumbleMaterial,
        chest.geometry,
        chest.material,
        pad.geometry,
        pad.material,
      ]) {
        resource.dispose();
      }
    },
  };
}

/**
 * One mesh per level material, for compiling shaders before play so that a block type
 * appearing for the first time cannot stall a level transition.
 */
export function materialSamples(assets: LevelAssets): THREE.Group {
  const group = new THREE.Group();
  for (const material of [
    assets.blockMaterial,
    assets.crumbleMaterial,
    assets.chest.material,
    assets.pad.material,
  ]) {
    group.add(new THREE.Mesh(assets.chest.geometry, material));
  }
  group.add(assets.padEffect.create());
  group.add(assets.portalEffect.create('start'),assets.portalEffect.create('exit'));
  return group;
}

export interface MeshStats {
  stepsDone: number;
  steps: number;
  /** Time spent building so far, and the longest single step. */
  buildMs: number;
  worstStepMs: number;
  /** Size of the vertex and index buffers this level owns. */
  meshBytes: number;
}

function bufferBytes(geometry: THREE.BufferGeometry): number {
  let bytes = geometry.getIndex()?.array.byteLength ?? 0;
  for (const attribute of Object.values(geometry.attributes)) {
    bytes += attribute.array.byteLength;
  }
  return bytes;
}

/**
 * Meshes of one level. Terrain that never changes is merged into chunks; blocks that
 * can disappear get their own mesh so hiding or restoring them costs nothing.
 */
export class LevelView {
  readonly group = new THREE.Group();
  private readonly layers: Layer[] = [];
  private readonly torches=new TorchField(this.group);
  private readonly removable = new Map<number, THREE.Object3D>();
  private readonly crumbles = new Map<number, { mesh: THREE.Object3D; origin: THREE.Vector3; angle: number }>();
  private readonly steps: (() => void)[] = [];
  private nextStep = 0;
  private buildMs = 0;
  private worstStepMs = 0;
  private meshBytes = 0;

  constructor(stage: VoxelStage, assets: LevelAssets) {
    this.group.name = 'Level';
    const source = chunkTo2DGrid(stage, 1);
    const terrain = source.map((row) =>
      row.map((type) =>
        type === BlockType.CHEST ||
        type === BlockType.CRUMBLE_PLATFORM ||
        type === BlockType.BOUNCE_PAD ||
        type === BlockType.PORTAL_START ||
        type === BlockType.PORTAL_EXIT
          ? BlockType.AIR
          : type
      )
    );

    for (let chunk = 0; chunk < CHUNK_COUNT; chunk += 1) {
      const from = Math.floor((chunk * stage.width) / CHUNK_COUNT);
      const to = Math.floor(((chunk + 1) * stage.width) / CHUNK_COUNT);
      this.steps.push(() =>
        this.addLayer(terrain, from, to - from, assets.blockMaterial, assets.builders)
      );
    }
    this.steps.push(() => {this.addObjects(source, assets);for(const e of stage.entities){
      if(e.type!==BlockType.TORCH)continue;
      const torch=assets.torchAssets.create();
      towerPosition(e.x+.5,e.y+.35,stage.width,-.30,torch.group.position);
      torch.group.rotation.y=towerFacing(e.x+.5,stage.width);
      this.group.add(torch.group);this.torches.add(torch);
    }});
  }

  get ready(): boolean {
    return this.nextStep >= this.steps.length;
  }

  get stats(): MeshStats {
    return {
      stepsDone: this.nextStep,
      steps: this.steps.length,
      buildMs: this.buildMs,
      worstStepMs: this.worstStepMs,
      meshBytes: this.meshBytes,
    };
  }

  buildStep(): void {
    const step = this.steps[this.nextStep];
    if (!step) return;
    const startedAt = performance.now();
    const layersBefore = this.layers.length;
    step();
    const elapsed = performance.now() - startedAt;
    this.nextStep += 1;
    this.buildMs += elapsed;
    this.worstStepMs = Math.max(this.worstStepMs, elapsed);
    for (const layer of this.layers.slice(layersBefore)) {
      this.meshBytes += bufferBytes(layer.mesh.geometry);
    }
  }

  finish(): void {
    while (!this.ready) this.buildStep();
  }

  /** Hides the blocks that are currently used up. */
  sync(isRemoved: (key: number) => boolean, crumbleProgress?: (key: number) => number | null): void {
    for (const [key, object] of this.removable) object.visible = !isRemoved(key);
    for (const [key, { mesh, origin, angle }] of this.crumbles) {
      mesh.position.copy(origin);
      const progress = crumbleProgress?.(key);
      if (progress === null || progress === undefined || !mesh.visible) continue;
      const shake = Math.sin(progress * Math.PI * 18) * BLOCK_SIZE * .018 * (.5 + progress * .5);
      mesh.position.x -= Math.sin(angle) * shake;
      mesh.position.z += Math.cos(angle) * shake;
      mesh.position.y += Math.sin(progress * Math.PI * 24) * BLOCK_SIZE * .008;
    }
  }

  updateTorchLights(camera:THREE.Vector3,elapsed:number):void{this.torches.update(camera,elapsed);}
  deactivateTorchLights():void{this.torches.deactivate();}

  dispose(): void {
    this.torches.dispose();
    // Layers receive shared materials, so this releases only their geometry.
    for (const layer of this.layers) layer.dispose();
    this.group.removeFromParent();
    this.group.clear();
    this.removable.clear();
    this.crumbles.clear();
  }

  private addLayer(
    grid: BlockGrid,
    columnOffset: number,
    columnSpan: number,
    material: THREE.Material,
    customBuilders?: ReadonlyMap<BlockType, CustomBlockBuilder>
  ): Layer {
    const layer = new Layer({
      circumference: CIRCUMFERENCE,
      grid,
      columnOffset,
      columnSpan,
      material,
      ...(customBuilders ? { customBuilders } : {}),
    });
    this.layers.push(layer);
    layer.mesh.castShadow=true;layer.mesh.receiveShadow=true;
    this.group.add(layer.mesh);
    return layer;
  }

  private addObjects(grid: BlockGrid, assets: LevelAssets): void {
    const columns = grid[0]?.length ?? 0;
    const place = (object: THREE.Object3D, x: number, y: number): void => {
      towerPosition(x + 0.5, y, columns, 0, object.position);
      object.rotation.y = towerFacing(x + 0.5, columns);
      this.group.add(object);
    };

    grid.forEach((row, y) => {
      row.forEach((type, x) => {
        const key = x + columns * y;
        if (type === BlockType.CRUMBLE_PLATFORM) {
          const single = grid.map((cells, cy) =>
            cells.map((_, cx) => (cx === x && cy === y ? type : BlockType.AIR))
          );
          const mesh = this.addLayer(single, x, 1, assets.crumbleMaterial).mesh;
          this.removable.set(key, mesh);
          this.crumbles.set(key, { mesh, origin: mesh.position.clone(), angle: (x + .5) / columns * Math.PI * 2 });
        } else if (type === BlockType.CHEST) {
          const mesh = new THREE.Mesh(assets.chest.geometry, assets.chest.material);
          place(mesh, x, y + 0.28);
          this.removable.set(key, mesh);
        } else if (type === BlockType.BOUNCE_PAD) {
          place(new THREE.Mesh(assets.pad.geometry, assets.pad.material), x, y + 0.125);
          place(assets.padEffect.create(),x,y);
        } else if (type === BlockType.PORTAL_START || type === BlockType.PORTAL_EXIT) {
          place(assets.portalEffect.create(type === BlockType.PORTAL_EXIT ? 'exit' : 'start'), x, y + 1.1);
        }
      });
    });
  }
}
