import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CORE_HEIGHT, CORE_RADIUS } from '../shared/constants';

export interface SceneHandle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  start(): void;
  dispose(): void;
}

export interface SceneOptions {
  coreRadius?: number;
  coreHeight?: number;
  onFrame?: (elapsed: number, camera: THREE.Camera) => void;
}

/**
 * Sets up the debug viewport: scene, camera, orbit controls and the core tube.
 * Callers pass real core dimensions once generated geometry is available.
 */
export function createScene(container: HTMLElement, options: SceneOptions = {}): SceneHandle {
  const coreRadius = options.coreRadius ?? CORE_RADIUS;
  const coreHeight = options.coreHeight ?? CORE_HEIGHT;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x151c20);

  const viewDistance = Math.max(coreHeight * 1.1, coreRadius * 6);
  const camera = new THREE.PerspectiveCamera(
    60,
    1,
    0.1,
    Math.max(200, viewDistance * 3)
  );
  camera.position.set(coreRadius * 0.45, coreHeight * 0.7, viewDistance);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, coreHeight / 2, 0);
  controls.enableDamping = true;
  controls.minDistance = 3;
  controls.maxDistance = Math.max(60, viewDistance * 2.5);
  controls.update();

  scene.add(new THREE.HemisphereLight(0xcfe4d6, 0x243036, 1.6));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
  sun.position.set(coreRadius * 2, coreHeight * 0.75, coreRadius * 3);
  scene.add(sun);

  const coreGeometry = new THREE.CylinderGeometry(coreRadius, coreRadius, coreHeight, 32);
  const coreMaterial = new THREE.MeshStandardMaterial({
    color: 0x5d706a,
    roughness: 0.85,
    metalness: 0.05,
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.position.y = coreHeight / 2;
  scene.add(core);

  const resize = (): void => {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };

  resize();
  window.addEventListener('resize', resize);

  let frameId = 0;
  const clock = new THREE.Clock();
  const animate = (): void => {
    frameId = requestAnimationFrame(animate);
    options.onFrame?.(clock.getElapsedTime(), camera);
    controls.update();
    renderer.render(scene, camera);
  };

  const start = (): void => {
    if (frameId === 0) animate();
  };

  const dispose = (): void => {
    cancelAnimationFrame(frameId);
    frameId = 0;
    window.removeEventListener('resize', resize);
    controls.dispose();
    coreGeometry.dispose();
    coreMaterial.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return { scene, camera, renderer, controls, start, dispose };
}
