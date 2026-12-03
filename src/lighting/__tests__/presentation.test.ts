import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BLOCK_SIZE } from '../../shared/constants';
import { JumpPadEffect, createEffectMaterial } from '../effects';
import { CLOUD_HEIGHTS, cloudVisibility, createPlainsGeometry, Landscape, plainHeight } from '../landscape';
import { SHARED_UNIFORMS } from '../shaders';
import { TitleScene } from '../../rendering/title_scene';
import { PortalEffect } from '../portal';

describe('landscape presentation',()=>{
  it('keeps the tower foundation flat and generates surrounding hills',()=>{
    const radius=1500;
    expect(plainHeight(0,0,radius)).toBe(-18);
    expect(plainHeight(radius+BLOCK_SIZE,0,radius)).toBe(-18);
    expect(plainHeight(9000,0,radius)).toBeGreaterThan(0);
    const geometry=createPlainsGeometry(radius);
    const points=geometry.getAttribute('position');
    expect(points.count).toBeGreaterThan(1000);
    for(let i=0;i<points.count;i++){
      if(Math.hypot(points.getX(i),points.getZ(i))<=radius+BLOCK_SIZE)expect(points.getY(i)).toBeCloseTo(-18);
    }
    geometry.dispose();
  });
  it('fades cloud banks in with altitude and retains them below the climber',()=>{
    const first=CLOUD_HEIGHTS[0];
    expect(cloudVisibility(0,first)).toBe(0);
    expect(cloudVisibility(15,first)).toBeGreaterThan(0);
    expect(cloudVisibility(first,first)).toBe(1);
    expect(cloudVisibility(47,first)).toBeGreaterThan(0);
    expect(cloudVisibility(120,first)).toBe(0);
  });
  it('moves absolute scenery below later portal-linked towers without moving game geometry',()=>{
    const scene=new THREE.Scene(),landscape=new Landscape(scene,1500);
    const marker=new THREE.Object3D();scene.add(marker);marker.position.y=320;
    landscape.update(73,72,3);
    expect(landscape.group.position.y).toBe(-72*BLOCK_SIZE);
    expect(marker.position.y).toBe(320);
    const clouds=landscape.group.children[1]!;
    expect(clouds.children.some(bank=>bank.visible)).toBe(true);
    for(const bank of clouds.children)for(const cloud of bank.children)expect(Math.hypot(cloud.position.x,cloud.position.z)).toBeGreaterThan(8000);
    landscape.dispose();expect(scene.children).not.toContain(landscape.group);
  });
  it('has a separate title scene and camera, with no gameplay state',()=>{
    const title=new TitleScene(1500,14400);
    title.camera.aspect=16/9;
    title.update(1);
    expect(title.scene.name).toBe('Title landscape');
    expect(title.camera.position.length()).toBeGreaterThan(18000);
    expect(title.scene.getObjectByName('Player')).toBeUndefined();
    title.dispose();
  });
});
describe('reusable aura shader',()=>{
  it('shares animated portal resources, uses a tall oval, and disposes them once',()=>{
    const effect=new PortalEffect(), a=effect.create('start'), b=effect.create('start'), exit=effect.create('exit');
    const face=a.children[0] as THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
    const second=b.children[0] as THREE.Mesh;
    const rim=a.children[1] as THREE.Mesh;
    expect(face.geometry).toBe(second.geometry);
    expect(face.material).toBe(second.material);
    expect((exit.children[0] as THREE.Mesh).material).not.toBe(face.material);
    expect(face.material.uniforms.uTime).toBe(SHARED_UNIFORMS.uTime);
    expect(face.material.depthWrite).toBe(false);
    const size=new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(size.x*1.8);
    const faceDisposed=vi.spyOn(face.geometry,'dispose'), rimDisposed=vi.spyOn(rim.geometry,'dispose');
    const materialDisposed=vi.spyOn(face.material,'dispose');
    effect.dispose();
    expect(faceDisposed).toHaveBeenCalledTimes(1);
    expect(rimDisposed).toHaveBeenCalledTimes(1);
    expect(materialDisposed).toHaveBeenCalledTimes(1);
  });
  it('shares the world clock and uses additive depth-tested transparency',()=>{
    const material=createEffectMaterial('ring',0x80ffd2);
    expect(material.uniforms.uTime).toBe(SHARED_UNIFORMS.uTime);
    expect(material.transparent).toBe(true);
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.uniforms.uMode!.value).toBe(0);
    material.dispose();
  });
  it('shares resources across pads, and releases geometry and materials once',()=>{
    const effect=new JumpPadEffect();
    const a=effect.create(), b=effect.create();
    const ringA=a.children[0] as THREE.Mesh,ringB=b.children[0] as THREE.Mesh;
    const column=a.children[1] as THREE.Mesh;
    expect(ringA.geometry).toBe(ringB.geometry);
    expect(ringA.material).toBe(ringB.material);
    expect(column.material).toBe(effect.columnMaterial);
    expect(column.position.y).toBeGreaterThan(ringA.position.y);
    const dispose=vi.spyOn(effect.ringMaterial,'dispose');
    effect.dispose();expect(dispose).toHaveBeenCalledOnce();
  });
});
