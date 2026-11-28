import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createBlockMaterial, SHARED_UNIFORMS, updateSharedUniforms } from '../index';

describe('shared shaders', () => {
  it('creates a block material with the common uniforms', () => {
    const material = createBlockMaterial();

    expect(material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(material.uniforms.uTime).toBe(SHARED_UNIFORMS.uTime);
    expect(material.vertexShader).toContain('uniform float uTime');
    expect(material.fragmentShader).toContain('uniform vec3 uLightDirection');

    material.dispose();
  });

  it('updates time and camera position for every material', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(1, 2, 3);
    camera.updateMatrixWorld();

    updateSharedUniforms(4, camera);

    expect(SHARED_UNIFORMS.uTime.value).toBe(4);
    expect(SHARED_UNIFORMS.uCameraPosition.value.x).toBe(1);
  });
});
