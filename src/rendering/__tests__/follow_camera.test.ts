import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FollowCamera } from '../follow_camera';
import { towerPosition } from '../level_view';

describe('player-centered zoom', () => {
  it('offers exactly three bounded distances and keeps the same player heading', () => {
    const follow = new FollowCamera(), camera = new THREE.PerspectiveCamera(60,16/9,1,100000);
    const distance = () => {
      follow.update(camera,13,20,50,1/60);
      camera.updateMatrixWorld();
      const target=towerPosition(13,22,50);
      const center=target.clone().project(camera);
      expect(center.x).toBeCloseTo(0,8);
      expect(center.y).toBeCloseTo(0,8);
      return camera.position.distanceTo(target);
    };
    const standard=distance();
    follow.zoomIn();const close=distance();
    for(let i=0;i<10;i++)follow.zoomIn();
    expect(distance()).toBeCloseTo(close);
    follow.zoomOut();expect(distance()).toBeCloseTo(standard);
    follow.zoomOut();const wide=distance();
    for(let i=0;i<10;i++)follow.zoomOut();
    expect(distance()).toBeCloseTo(wide);
    expect(close).toBeLessThan(standard);
    expect(standard).toBeLessThan(wide);
  });
});
