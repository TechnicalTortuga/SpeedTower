import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createSynthwaveCoreMaterial, SynthwaveEnvironment, synthwaveProgress } from '../../synthwave';
import { createBlockMaterial, setSynthwaveBlocks } from '../index';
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
