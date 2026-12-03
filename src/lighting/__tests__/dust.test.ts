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
  it('bursts at the collapsed block height and fades within the bounded pool',()=>{
    const scene=new THREE.Scene(),dust=new MotionParticles(scene);
    const points=scene.getObjectByName('Pixel dust') as THREE.Points;
    dust.crumble(3,80,50);
    const position=points.geometry.getAttribute('position');
    const progress=points.geometry.getAttribute('aDustProgress');
    const active=Array.from({length:PARTICLE_COUNT},(_,i)=>i).filter(i=>progress.getX(i)===0);
    expect(active).toHaveLength(22);
    for(const i of active)expect(position.getY(i)).toBeGreaterThanOrEqual(80*200);
    for(let i=0;i<20;i++)dust.update(.05);
    expect(Array.from(progress.array).every(value=>value===1)).toBe(true);
    expect(position.count).toBe(PARTICLE_COUNT);
    dust.dispose();
  });
});
