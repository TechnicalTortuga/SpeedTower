import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createSynthwaveCoreMaterial, SynthwaveEnvironment, synthwaveProgress } from '../../synthwave';
import { createBlockMaterial, setSynthwaveBlocks } from '../index';
import { SYNTHWAVE_BEAT, setSynthwavePulse } from '../../neon_pulse';
describe('synthwave environment', () => {
  it('reveals night and overhead matrix gradually at climb height', () => {
    expect(synthwaveProgress(0)).toEqual({ night:0, matrix:0 });
    const mid=synthwaveProgress(42);
    expect(mid.night).toBeGreaterThan(.2);
    expect(mid.night).toBeLessThan(1);
    expect(mid.matrix).toBeGreaterThan(0);
    expect(mid.matrix).toBeLessThan(1);
    expect(synthwaveProgress(72)).toEqual({ night:1, matrix:1 });
  });
  it('uses integral cylindrical cells and restores the regular block shader', () => {
    const material=createSynthwaveCoreMaterial(1495,14400);
    expect(material.uniforms.uCells!.value.y).toBe(72);
    expect(Number.isInteger(material.uniforms.uCells!.value.x)).toBe(true);
    const blocks=createBlockMaterial();
    setSynthwaveBlocks(true);
    expect(blocks.uniforms.uSynthwave!.value).toBe(1);
    setSynthwaveBlocks(false);
    expect(blocks.uniforms.uSynthwave!.value).toBe(0);
    material.dispose();blocks.dispose();
  });
  it('shares a bounded beat uniform between the core and structural materials', () => {
    const core=createSynthwaveCoreMaterial(1495,14400);
    const blocks=createBlockMaterial();
    expect(core.uniforms.uBeat).toBe(SYNTHWAVE_BEAT);
    expect(blocks.uniforms.uBeat).toBe(SYNTHWAVE_BEAT);
    setSynthwavePulse(.76);
    expect(core.uniforms.uBeat!.value).toBe(.76);
    setSynthwavePulse(10);expect(blocks.uniforms.uBeat!.value).toBe(1);
    setSynthwavePulse(NaN);expect(SYNTHWAVE_BEAT.value).toBe(0);
    core.dispose();blocks.dispose();
  });
  it('repeats overhead matrix planes for endless altitude without growing the scene unbounded',()=>{
    const theme=new SynthwaveEnvironment(new THREE.Scene());
    const camera=new THREE.PerspectiveCamera(60,16/9,10,50000);
    theme.setActive(true,250);theme.update(camera,250,0,true);
    const first=theme.group.children.filter(c=>c instanceof THREE.LineSegments);
    expect(first.some(c=>c.position.y>0)).toBe(true);
    theme.update(camera,1000,0,true);
    expect(theme.group.children.filter(c=>c instanceof THREE.LineSegments).length).toBeLessThanOrEqual(4);
    theme.setActive(false);
    expect(theme.group.children.filter(c=>c instanceof THREE.LineSegments).length).toBe(1);
    theme.dispose();
  });
  it('can activate, reset, and dispose of decorative scenery independently', () => {
    const scene=new THREE.Scene();
    const theme=new SynthwaveEnvironment(scene);
    expect(theme.group.visible).toBe(false);
    theme.setActive(true,65);
    const camera=new THREE.PerspectiveCamera(60,16/9,10,50000);
    theme.update(camera,65,0);
    expect(theme.group.visible).toBe(true);
    expect(theme.group.children.some(c=>c instanceof THREE.LineSegments && c.visible)).toBe(true);
    theme.setActive(false);
    expect(theme.group.visible).toBe(false);
    theme.dispose();
    expect(scene.children.length).toBe(0);
  });
});
