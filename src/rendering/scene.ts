import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { PsxPostShader } from '../lighting/post_process';
import { pixelTile } from '../lighting/pixel_materials';
import { BLOCK_SIZE } from '../shared/constants';
import { createSynthwaveCoreMaterial } from '../lighting/synthwave';

export interface SceneHandle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  start(): void;
  setSynthwave(active: boolean): void;
  setCoreSections(indices:readonly number[]):void;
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
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);
  const composer=new EffectComposer(renderer);
  const renderPass=new RenderPass(scene,camera);
  const outputPass=new OutputPass();
  const postPass=new ShaderPass(PsxPostShader);
  composer.addPass(renderPass);composer.addPass(outputPass);composer.addPass(postPass);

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
  const synthwaveCoreMaterial=createSynthwaveCoreMaterial(coreRadius,coreHeight);
  const core = new THREE.Mesh<THREE.CylinderGeometry,THREE.Material>(coreGeometry, coreMaterial);
  core.position.y = coreHeight / 2;
  core.castShadow=true;core.receiveShadow=true;
  scene.add(core);
  const extraCores=new Map<number,THREE.Mesh<THREE.CylinderGeometry,THREE.Material>>();

  let presentation: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null = null;
  const resize = (): void => {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (presentation) { presentation.camera.aspect = camera.aspect; presentation.camera.updateProjectionMatrix(); }
    renderer.setSize(width, height, false);
    composer.setSize(width,height);
    (postPass.uniforms.uResolution!.value as THREE.Vector2).set(width*renderer.getPixelRatio(),height*renderer.getPixelRatio());
  };

  resize();
  window.addEventListener('resize', resize);

  let frameId = 0;
  const startedAt = performance.now();
  const animate = (): void => {
    frameId = requestAnimationFrame(animate);
    options.onFrame?.((performance.now() - startedAt) / 1000, camera);
    const renderStartedAt = performance.now();
    renderPass.scene = presentation?.scene ?? scene;
    renderPass.camera = presentation?.camera ?? camera;
    composer.render();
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
    for(const mesh of extraCores.values())mesh.removeFromParent();extraCores.clear();
    coreGeometry.dispose();
    coreMaterial.dispose();synthwaveCoreMaterial.dispose();
    postPass.dispose();outputPass.dispose();composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };

  const setPresentation = (next: typeof presentation): void => {
    presentation=next;
    if(next){next.camera.aspect=camera.aspect;next.camera.updateProjectionMatrix();}
  };
  const setSynthwave=(active:boolean):void=>{
    core.material=active?synthwaveCoreMaterial:coreMaterial;
    for(const mesh of extraCores.values())mesh.material=core.material;
  };
  const setCoreSections=(indices:readonly number[]):void=>{
    const wanted=new Set(indices);core.visible=wanted.has(0);
    for(const [index,mesh] of extraCores)if(!wanted.has(index)){mesh.removeFromParent();extraCores.delete(index);}
    for(const index of wanted)if(index!==0&&!extraCores.has(index)){
      const mesh=new THREE.Mesh(coreGeometry,core.material);mesh.position.y=(index+.5)*coreHeight;
      mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);extraCores.set(index,mesh);
    }
  };
  return { scene, camera, renderer, start, dispose, setPresentation,setSynthwave,setCoreSections };
}
