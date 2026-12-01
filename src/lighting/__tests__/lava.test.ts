import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createLavaMaterial, lavaBubble, lavaSwellAt, LAVA_RIPPLE_LIMIT } from '../lava';
import { pixelTile } from '../pixel_materials';
describe('paired lava color and emissive shader',()=>{
  it('provides repeatable pixel-filtered color and emissive fallbacks',()=>{
    for(const kind of ['lava','lava-emissive'] as const){
      const texture=pixelTile(kind);
      expect(texture.image.width).toBe(32);
      expect(texture.wrapS).toBe(THREE.RepeatWrapping);
      expect(texture.magFilter).toBe(THREE.NearestFilter);
      expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);
      texture.dispose();
    }
  });
  it('grows larger deterministic bubbles and shares a bounded pop timing with the ripple shader',()=>{
    const bubble0=lavaBubble(1984,0,0);
    expect(lavaBubble(1984,0,0)).toEqual(bubble0);
    const samples=Array.from({length:100},(_,i)=>lavaBubble(1984,0,i*.1));
    expect(Math.max(...samples.map(b=>b.size))).toBeGreaterThan(140);
    const popped=samples.find(b=>b.popAge>=0&&b.popAge<1);
    expect(popped?.size).toBe(0);
    expect(popped?.strength).toBeGreaterThan(.5);
    expect(Math.abs(lavaSwellAt(400,500,3))).toBeLessThanOrEqual(27);
    const material=createLavaMaterial();
    expect(material.uniforms.uRipples!.value).toHaveLength(LAVA_RIPPLE_LIMIT);
    expect(material.vertexShader).toContain('world.y+=');
    expect(material.vertexShader).toContain('thickRipple');
    material.dispose();
  });
  it('samples both maps with common warped coordinates and disposes both',()=>{
    const material=createLavaMaterial();
    const color=material.uniforms.uLava!.value as THREE.Texture;
    const emissive=material.uniforms.uLavaEmissive!.value as THREE.Texture;
    expect(color).not.toBe(emissive);
    expect(material.fragmentShader).toContain('texture2D(uLavaEmissive,uvA)');
    expect(material.fragmentShader).toContain('texture2D(uLava,uvA)');
    const disposeColor=vi.fn(),disposeEmissive=vi.fn();
    color.addEventListener('dispose',disposeColor);emissive.addEventListener('dispose',disposeEmissive);
    material.dispose();
    expect(disposeColor).toHaveBeenCalledOnce();expect(disposeEmissive).toHaveBeenCalledOnce();
  });
});
