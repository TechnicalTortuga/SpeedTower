import * as THREE from 'three';
import { describe,expect,it } from 'vitest';
import { createDustAtlas,createDustMaterial,DUST_FRAMES } from '../dust';
import { MotionParticles,PARTICLE_COUNT } from '../../rendering/particles';
import { createPlayer } from '../../player/controller';

describe('pixel dust',()=>{
  it('uses four discrete, transparent nearest-filtered 8×8 masks',()=>{
    const atlas=createDustAtlas();
    expect(DUST_FRAMES.every(rows=>rows.length===8&&rows.every(row=>row.length===8))).toBe(true);
    expect(atlas.image.width).toBe(32);
    expect(atlas.image.height).toBe(8);
    expect(atlas.magFilter).toBe(THREE.NearestFilter);
    const material=createDustMaterial(atlas);
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.transparent).toBe(true);
    material.dispose();atlas.dispose();
  });
  it('keeps emissions in one fixed pool and retires particles on reset',()=>{
    const scene=new THREE.Scene(),dust=new MotionParticles(scene);
    const points=scene.getObjectByName('Pixel dust') as THREE.Points;
    const before=createPlayer(3,2);
    const after={...before,grounded:false,vy:8};
    expect(dust.tick(before,after,50,1/120)).toBe('jump');
    dust.update(.016);
    const progress=points.geometry.getAttribute('aDustProgress');
    expect(progress.count).toBe(PARTICLE_COUNT);
    expect(Array.from(progress.array).some(v=>v<1)).toBe(true);
    for(let i=0;i<200;i++)dust.tick(before,after,50,1/120);
    expect(points.geometry.getAttribute('position').count).toBe(PARTICLE_COUNT);
    dust.clear();
    expect(Array.from(progress.array).every(v=>v===1)).toBe(true);
    dust.dispose();expect(scene.getObjectByName('Pixel dust')).toBeUndefined();
  });
});
