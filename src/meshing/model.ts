import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import type { BlockCell, CustomBlockBuilder, ModelSpec } from './layer';

/** A loaded model whose meshes share one bounds, preserving their relative offsets. */
export interface ModelGeometrySet {
  geometries: readonly THREE.BufferGeometry[];
  bounds: THREE.Box3;
}

const geometryCache = new Map<string, Promise<ModelGeometrySet>>();

export type VerticalAnchor = 'bottom' | 'center' | 'top';

export interface CellModelOptions {
  /** Flip local X before placement; used for mirrored left/right variants. */
  mirrorX?: boolean;
  /** Extra counter-clockwise rotation about Y, in radians, before placement. */
  rotationYOffset?: number;
  /** Which part of the model lines up with the cell vertically. */
  verticalAnchor?: VerticalAnchor;
  /** Stretch vertical geometry to span the full cell height, keeping width fit. */
  fillCellHeight?: boolean;
}

/** Loads and centre-pivots an OBJ once per URL, reusing it for every cell. */
export function loadModelGeometries(url: string): Promise<ModelGeometrySet> {
  let cached = geometryCache.get(url);
  if (!cached) {
    cached = parseObj(url);
    geometryCache.set(url, cached);
  }
  return cached;
}

/** Builds a model that fills one block cell and faces outward. */
export function createCellModelBuilder(
  model: ModelGeometrySet,
  options: CellModelOptions = {}
): CustomBlockBuilder {
  const size = new THREE.Vector3();

  return (cell: BlockCell): ModelSpec[] => {
    const angle = (cell.startAngle + cell.endAngle) / 2;
    model.bounds.getSize(size);

    const extent = Math.max(size.x, size.y, size.z);
    if (extent <= 0) return [];

    const scale = cell.size / extent;
    const scaleY =
      options.fillCellHeight && size.y > 0 ? cell.size / size.y : scale;
    const anchor = options.verticalAnchor ?? 'bottom';
    const modelCenterY = (model.bounds.min.y + model.bounds.max.y) / 2;
    const anchorY =
      anchor === 'top'
        ? cell.top - model.bounds.max.y * scaleY
        : anchor === 'center'
          ? (cell.bottom + cell.top) / 2 - modelCenterY * scaleY
          : cell.bottom - model.bounds.min.y * scaleY;

    const matrix = new THREE.Matrix4()
      .makeTranslation(
        Math.cos(angle) * cell.radius,
        anchorY,
        Math.sin(angle) * cell.radius
      )
      .multiply(
        new THREE.Matrix4().makeRotationY(
          Math.PI / 2 - angle + (options.rotationYOffset ?? 0)
        )
      )
      .multiply(
        new THREE.Matrix4().makeScale(
          options.mirrorX ? -scale : scale,
          scaleY,
          scale
        )
      );

    return model.geometries.map((geometry) => ({ geometry, matrix, color: cell.color }));
  };
}

async function parseObj(url: string): Promise<ModelGeometrySet> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load model ${url}: HTTP ${response.status}`);
  }

  const object = new OBJLoader().parse(await response.text());
  object.updateMatrixWorld(true);

  const entries: Array<{ geometry: THREE.BufferGeometry; bounds: THREE.Box3 }> = [];
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;

    const geometry = child.geometry.clone();
    geometry.applyMatrix4(child.matrixWorld);
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();

    geometry.computeBoundingBox();
    if (geometry.boundingBox) {
      entries.push({ geometry, bounds: geometry.boundingBox.clone() });
    }
  });

  if (entries.length === 0) {
    throw new Error(`Model ${url} contains no meshes.`);
  }

  const combined = new THREE.Box3();
  for (const entry of entries) combined.union(entry.bounds);
  const center = combined.getCenter(new THREE.Vector3());

  for (const entry of entries) {
    entry.geometry.translate(-center.x, -center.y, -center.z);
    entry.geometry.computeBoundingBox();
  }

  const bounds = new THREE.Box3();
  for (const entry of entries) {
    if (entry.geometry.boundingBox) bounds.union(entry.geometry.boundingBox);
  }

  return { geometries: entries.map((entry) => entry.geometry), bounds };
}
