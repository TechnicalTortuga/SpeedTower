import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import type { BlockCell, CustomBlockBuilder, ModelSpec } from './layer';

const geometryCache = new Map<string, Promise<THREE.BufferGeometry[]>>();

export interface CellModelOptions {
  /** Flip local X before placement; used for mirrored left/right variants. */
  mirrorX?: boolean;
  /** Extra counter-clockwise rotation about Y, in radians, before placement. */
  rotationYOffset?: number;
}

/** Loads and centre-pivots an OBJ once per URL, reusing it for every cell. */
export function loadModelGeometries(url: string): Promise<THREE.BufferGeometry[]> {
  let cached = geometryCache.get(url);
  if (!cached) {
    cached = parseObj(url);
    geometryCache.set(url, cached);
  }
  return cached;
}

/** Builds a model that fills one block cell, sits on its floor and faces outward. */
export function createCellModelBuilder(
  geometries: readonly THREE.BufferGeometry[],
  options: CellModelOptions = {}
): CustomBlockBuilder {
  const size = new THREE.Vector3();

  return (cell: BlockCell): ModelSpec[] => {
    const angle = (cell.startAngle + cell.endAngle) / 2;
    const specs: ModelSpec[] = [];

    for (const geometry of geometries) {
      const bounds = geometry.boundingBox;
      if (!bounds) continue;

      bounds.getSize(size);
      const extent = Math.max(size.x, size.y, size.z);
      if (extent <= 0) continue;

      const scale = cell.size / extent;
      const matrix = new THREE.Matrix4()
        .makeTranslation(
          Math.cos(angle) * cell.radius,
          cell.bottom - bounds.min.y * scale,
          Math.sin(angle) * cell.radius
        )
        .multiply(
          new THREE.Matrix4().makeRotationY(
            Math.PI / 2 - angle + (options.rotationYOffset ?? 0)
          )
        )
        .multiply(
          new THREE.Matrix4().makeScale(options.mirrorX ? -scale : scale, scale, scale)
        );

      specs.push({ geometry, matrix, color: cell.color });
    }

    return specs;
  };
}

async function parseObj(url: string): Promise<THREE.BufferGeometry[]> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load model ${url}: HTTP ${response.status}`);
  }

  const object = new OBJLoader().parse(await response.text());
  object.updateMatrixWorld(true);

  const geometries: THREE.BufferGeometry[] = [];
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;

    const geometry = child.geometry.clone();
    geometry.applyMatrix4(child.matrixWorld);
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();

    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    if (bounds) {
      const center = bounds.getCenter(new THREE.Vector3());
      geometry.translate(-center.x, -center.y, -center.z);
      geometry.computeBoundingBox();
    }

    geometries.push(geometry);
  });

  if (geometries.length === 0) {
    throw new Error(`Model ${url} contains no meshes.`);
  }
  return geometries;
}
