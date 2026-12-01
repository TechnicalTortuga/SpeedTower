import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createLavaMaterial } from '../lava';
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
