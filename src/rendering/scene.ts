import * as THREE from 'three';
import { pixelTile } from '../lighting/pixel_materials';
import { BLOCK_SIZE } from '../shared/constants';

export interface SceneHandle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  start(): void;
  setPresentation(presentation: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null): void;
  dispose(): void;
}

export interface SceneOptions {
  coreRadius: number;
  coreHeight: number;
  /** Runs before each render and may move the camera. */
  onFrame?: (elapsed: number, camera: THREE.PerspectiveCamera) => void;
  /** Runs after each render with the CPU time the render call took. */
  onRendered?: (renderMs: number) => void;
}

/** Sets up the viewport: scene, camera, lights and the core tube. */
export function createScene(container: HTMLElement, options: SceneOptions): SceneHandle {
  const { coreRadius, coreHeight } = options;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x151c20);

  const viewDistance = Math.max(coreHeight * 1.1, coreRadius * 6);
  const camera = new THREE.PerspectiveCamera(
    60,
    1,
    Math.max(1, coreRadius * 0.01),
    Math.max(200, viewDistance * 3)
  );

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xcfe4d6, 0x243036, 1.6));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
  sun.position.set(coreRadius * 2, coreHeight * 0.75, coreRadius * 3);
  scene.add(sun);

  const coreGeometry = new THREE.CylinderGeometry(coreRadius, coreRadius, coreHeight, 96);
  const stone = pixelTile('stone');
  stone.repeat.set(Math.round(2 * Math.PI * coreRadius / (2 * BLOCK_SIZE)), Math.round(coreHeight / (2 * BLOCK_SIZE)));
  const coreMaterial = new THREE.MeshStandardMaterial({
    map: stone,
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.position.y = coreHeight / 2;
  scene.add(core);

  let presentation: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null = null;
  const resize = (): void => {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (presentation) { presentation.camera.aspect = camera.aspect; presentation.camera.updateProjectionMatrix(); }
    renderer.setSize(width, height, false);
  };

  resize();
  window.addEventListener('resize', resize);

  let frameId = 0;
  const startedAt = performance.now();
  const animate = (): void => {
    frameId = requestAnimationFrame(animate);
    options.onFrame?.((performance.now() - startedAt) / 1000, camera);
    const renderStartedAt = performance.now();
    renderer.render(presentation?.scene ?? scene, presentation?.camera ?? camera);
    options.onRendered?.(performance.now() - renderStartedAt);
  };

  const start = (): void => {
    if (frameId === 0) animate();
  };

  const dispose = (): void => {
    cancelAnimationFrame(frameId);
    frameId = 0;
    window.removeEventListener('resize', resize);
    stone.dispose();
    coreGeometry.dispose();
    coreMaterial.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };

  const setPresentation = (next: typeof presentation): void => {
    presentation=next;
    if(next){next.camera.aspect=camera.aspect;next.camera.updateProjectionMatrix();}
  };
  return { scene, camera, renderer, start, dispose, setPresentation };
}
