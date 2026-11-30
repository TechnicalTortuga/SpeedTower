import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import type { PlayerState } from '../player/controller';
import { towerPosition } from './level_view';
const COUNT = 96;
export type MotionEffect = 'land' | 'jump' | 'wall' | 'run';
export function movementEffect(before: PlayerState, after: PlayerState): MotionEffect | null {
  if (!before.grounded && after.grounded) return 'land';
  if (after.wallLock > before.wallLock && after.vy > 0) return 'wall';
  if (before.grounded && !after.grounded && after.vy > 0) return 'jump';
  return null;
}
export class MotionParticles {
  private readonly positions = new Float32Array(COUNT * 3);
  private readonly colors = new Float32Array(COUNT * 3);
  private readonly particles = Array.from({length: COUNT}, () => ({ life: 0, velocity: new THREE.Vector3() }));
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.PointsMaterial({ size: BLOCK_SIZE * .09, vertexColors: true, transparent: true, opacity: .85, depthWrite: false });
  private readonly points = new THREE.Points(this.geometry, this.material);
  private cursor = 0;
  private trail = 0;
  constructor(scene: THREE.Scene) {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points.frustumCulled = false; scene.add(this.points); this.clear();
  }
  tick(before: PlayerState, after: PlayerState, columns: number, dt: number): MotionEffect | null {
    const effect = movementEffect(before, after);
    this.trail += dt;
    if (effect) this.burst(after, columns, effect);
    else if (after.grounded && Math.abs(after.vx) > 3 && this.trail > .085) {
      this.trail = 0; this.burst(after, columns, 'run');
    }
    return effect;
  }
  private burst(p: PlayerState, columns: number, effect: MotionEffect): void {
    const origin = towerPosition(p.x, p.y + (effect === 'wall' ? .5 : .05), columns, .42);
    const angle = p.x / columns * Math.PI * 2;
    const color = new THREE.Color(effect === 'wall' ? 0xf0c977 : 0xc4b899);
    const count = effect === 'run' ? 2 : effect === 'land' ? 10 : 6;
    for (let n = 0; n < count; n++) {
      const i = this.cursor++ % COUNT, particle = this.particles[i]!;
      const side = Math.random() - .5;
      particle.life = .28 + Math.random() * .25;
      particle.velocity.set(-Math.sin(angle) * side * BLOCK_SIZE, (Math.random() * .9 + .2) * BLOCK_SIZE, Math.cos(angle) * side * BLOCK_SIZE);
      this.positions.set([origin.x, origin.y, origin.z], i * 3);
      this.colors.set([color.r, color.g, color.b], i * 3);
    }
  }
  update(dt: number): void {
    dt = Math.min(.05, Math.max(0, dt));
    this.particles.forEach((p,i) => {
      const j = i * 3;
      if (p.life <= 0) { this.positions[j + 1] = -1e7; return; }
      p.life -= dt; p.velocity.y -= BLOCK_SIZE * 1.8 * dt;
      this.positions[j]! += p.velocity.x * dt; this.positions[j+1]! += p.velocity.y * dt; this.positions[j+2]! += p.velocity.z * dt;
    });
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.attributes.color!.needsUpdate = true;
  }
  clear(): void { for (const p of this.particles) p.life = 0; this.trail = 0; this.update(0); }
  dispose(): void { this.points.removeFromParent(); this.geometry.dispose(); this.material.dispose(); }
}
