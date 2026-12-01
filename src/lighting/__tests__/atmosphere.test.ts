import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ATMOSPHERE, AtmosphereRig, fogAmount, lavaBounce } from '../atmosphere';
import { createBlockMaterial } from '../shaders';

describe('themed atmospheric lighting',()=>{
  it('keeps the gameplay distance clear but introduces depth behind it',()=>{
    expect(fogAmount(3000,.000075)).toBeLessThan(.08);
    expect(fogAmount(10000,.000075)).toBeGreaterThan(.4);
    expect(lavaBounce(10000,0)).toBeLessThan(.03);
    expect(lavaBounce(0,0)).toBe(1);
  });
  it('uses the existing scene key and hemisphere, applies fog and resets the theme',()=>{
    const scene=new THREE.Scene();
    const key=new THREE.DirectionalLight(),hemi=new THREE.HemisphereLight();
    scene.add(key,hemi);
    const rig=new AtmosphereRig(scene,1400);
    const camera=new THREE.PerspectiveCamera();camera.position.set(3000,700,3500);
    rig.setTheme('lava');rig.update(camera,-400,2);
    expect(scene.fog).toBeInstanceOf(THREE.FogExp2);
    expect((scene.fog as THREE.FogExp2).density).toBe(.000075);
    expect(ATMOSPHERE.uLavaLight.value).toBeGreaterThan(.7);
    expect(key.intensity).toBeLessThan(2);
    expect(key.castShadow).toBe(true);
    const direction=key.position.clone().sub(key.target.position).normalize();
    camera.position.set(-3500,2000,-1500);
    rig.update(camera,-400,2.5);
    expect(key.position.clone().sub(key.target.position).normalize().distanceTo(direction)).toBeLessThan(1e-10);
    expect(key.target.position.toArray()).toEqual([0,2000,0]);
    const block=createBlockMaterial();
    expect(block.uniforms.uLavaHeight).toBe(ATMOSPHERE.uLavaHeight);
    expect(block.fragmentShader).toContain('lavaInfluence');
    expect(block.fragmentShader).toContain('fogged');
    expect(block.fragmentShader).toContain('getShadowMask');
    rig.setTheme('synthwave');
    expect(ATMOSPHERE.uLavaLight.value).toBe(0);
    expect(ATMOSPHERE.uFogDensity.value).toBe(.000022);
    rig.setTheme('classic');block.dispose();rig.dispose();
    expect(scene.fog).toBeNull();
  });
});
