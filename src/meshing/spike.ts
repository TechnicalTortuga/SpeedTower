import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import spikeUrl from '../assets/models/spike.obj?url';
import type { BlockCell, CustomBlockBuilder, ModelSpec } from './layer';

let cachedGeometries: Promise<THREE.BufferGeometry[]> | undefined;

/** Loads and centre-pivots the OBJ once, reusing it for every spike cell. */
export function loadSpikeGeometries(): Promise<THREE.BufferGeometry[]> {
  cachedGeometries ??= parseSpikeObj();
  return cachedGeometries;
}

/** Builds hazard spikes that fill one block cell, sit on its floor and face outward. */
export function createSpikeBuilder(geometries: readonly THREE.BufferGeometry[]): CustomBlockBuilder {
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
        .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2 - angle))
        .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

      specs.push({ geometry, matrix, color: cell.color });
    }

    return specs;
  };
}

async function parseSpikeObj(): Promise<THREE.BufferGeometry[]> {
  const response = await fetch(spikeUrl);
  if (!response.ok) {
    throw new Error(`Failed to load spike model: HTTP ${response.status}`);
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
    throw new Error('Spike OBJ contains no meshes.');
  }
  return geometries;
}
