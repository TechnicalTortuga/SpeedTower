import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { createShaderMaterial } from './shaders';
import effectVertex from './shaders/effect.vert.glsl?raw';
import effectFragment from './shaders/effect.frag.glsl?raw';

export type EffectMode = 'ring' | 'column';
/** Shared shader parameters for world-space energy effects (pads and future abilities). */
export function createEffectMaterial(mode: EffectMode, color: THREE.ColorRepresentation, strength = 1): THREE.ShaderMaterial {
  const material=createShaderMaterial({
    vertexShader:effectVertex,fragmentShader:effectFragment,vertexColors:false,transparent:true,side:THREE.DoubleSide,
    uniforms:{uEffectColor:{value:new THREE.Color(color)},uStrength:{value:strength},uMode:{value:mode==='ring'?0:1}}
  });
  material.depthTest=true; material.depthWrite=false; material.blending=THREE.AdditiveBlending;
  material.forceSinglePass=true;
  return material;
}

/** Resources are shared across every pad and level; dispose only when level assets are closed. */
export class JumpPadEffect {
  readonly ring = new THREE.PlaneGeometry(1.9*BLOCK_SIZE,1.9*BLOCK_SIZE);
  readonly column = new THREE.CylinderGeometry(.62*BLOCK_SIZE,.76*BLOCK_SIZE,1.7*BLOCK_SIZE,24,1,true);
  readonly ringMaterial=createEffectMaterial('ring',0x80ffd2,1.15);
  readonly columnMaterial=createEffectMaterial('column',0x5affbd,.9);
  create(): THREE.Group {
    const group=new THREE.Group();group.name='Jump pad aura';
    const ring=new THREE.Mesh(this.ring,this.ringMaterial);
    ring.rotation.x=-Math.PI/2;ring.position.y=.27*BLOCK_SIZE;
    const column=new THREE.Mesh(this.column,this.columnMaterial);
    column.position.y=1.08*BLOCK_SIZE;
    ring.renderOrder=3;column.renderOrder=3;
    group.add(ring,column);return group;
  }
  dispose(): void {
    this.ring.dispose();this.column.dispose();this.ringMaterial.dispose();this.columnMaterial.dispose();
  }
}
