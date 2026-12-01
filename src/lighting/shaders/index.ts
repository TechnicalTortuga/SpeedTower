import * as THREE from 'three';
import { pixelTile } from '../pixel_materials';
import { SYNTHWAVE_BEAT } from '../neon_pulse';
import { ATMOSPHERE, atmosphereGLSL } from '../atmosphere';
import blockFragmentSource from './block.frag.glsl?raw';
import blockVertexSource from './block.vert.glsl?raw';
import commonSource from './common.glsl?raw';

const SYNTHWAVE = { value: 0 };
export function setSynthwaveBlocks(active:boolean):void { SYNTHWAVE.value=active?1:0; }
export const TORCH_LIMIT=6;
export const SHARED_TORCHES={uTorchPositions:{value:Array.from({length:TORCH_LIMIT},()=>new THREE.Vector3())},uTorchStrengths:{value:new Float32Array(TORCH_LIMIT)}};
export function clearTorchLights():void{SHARED_TORCHES.uTorchStrengths.value.fill(0);}

/** Uniform objects are shared by reference so every material sees the same values. */
export const SHARED_UNIFORMS = {
  uTime: { value: 0 },
  uCameraPosition: { value: new THREE.Vector3() },
  uLightDirection: ATMOSPHERE.uLightDirection,
};

export interface ShaderMaterialOptions {
  vertexShader: string;
  fragmentShader: string;
  uniforms?: Record<string, THREE.IUniform>;
  vertexColors?: boolean;
  transparent?: boolean;
  side?: THREE.Side;
}

/** The one way to make a ShaderMaterial in this project. */
export function createShaderMaterial(options: ShaderMaterialOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...SHARED_UNIFORMS, ...(options.uniforms ?? {}) },
    vertexShader: `${commonSource}\n${options.vertexShader}`,
    fragmentShader: `${commonSource}\n${options.fragmentShader}`,
    vertexColors: options.vertexColors ?? true,
    transparent: options.transparent ?? false,
    side: options.side ?? THREE.FrontSide,
  });
}

export function createBlockMaterial(): THREE.ShaderMaterial {
  const stone = pixelTile('stone'), wood = pixelTile('wood'), metal = pixelTile('metal');
  const material = createShaderMaterial({ vertexShader: blockVertexSource, fragmentShader: atmosphereGLSL+'\n'+blockFragmentSource,
    uniforms: { uStone: { value: stone }, uWood: { value: wood }, uMetal: { value: metal }, uSynthwave:SYNTHWAVE, uBeat:SYNTHWAVE_BEAT, ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...ATMOSPHERE, ...SHARED_TORCHES }
  });
  material.lights=true;
  material.addEventListener('dispose', () => { stone.dispose(); wood.dispose(); metal.dispose(); });
  return material;
}

export function updateSharedUniforms(elapsed: number, camera: THREE.Camera): void {
  SHARED_UNIFORMS.uTime.value = elapsed;
  camera.getWorldPosition(SHARED_UNIFORMS.uCameraPosition.value);
}
