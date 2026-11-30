import * as THREE from 'three';
import { PLAYER_HEIGHT, PLAYER_WIDTH } from '../player/tuning';
import { BLOCK_SIZE } from '../shared/constants';
import { towerFacing, towerPosition } from './level_view';

/** The avatar stands slightly in front of the block centres so ladders sit behind it. */
const OUTWARD = 0.3;
/** The ghost runs just behind the player, who therefore stays on top when they overlap. */
const GHOST_OUTWARD = 0.2;

export interface PlayerPose {
  x: number;
  y: number;
  facing: -1 | 1;
  shield: boolean;
  speedBoost: boolean;
  jumpBoost: boolean;
}

export class PlayerView {
  readonly group = new THREE.Group();
  private readonly bodyGeometry = new THREE.BoxGeometry(
    PLAYER_WIDTH * BLOCK_SIZE,
    PLAYER_HEIGHT * BLOCK_SIZE,
    0.4 * BLOCK_SIZE
  );
  private readonly visorGeometry = new THREE.BoxGeometry(
    0.35 * BLOCK_SIZE,
    0.22 * BLOCK_SIZE,
    0.1 * BLOCK_SIZE
  );
  private readonly shieldGeometry = new THREE.SphereGeometry(1.05 * BLOCK_SIZE, 20, 14);
  private readonly bodyMaterial: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  private readonly visorMaterial: THREE.MeshBasicMaterial;
  private readonly shieldMaterial = new THREE.MeshBasicMaterial({
    color: 0x6fd8ff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  private readonly visor: THREE.Mesh;
  private readonly shield: THREE.Mesh;

  /** A ghost is a see-through copy that keeps one colour. */
  constructor(private readonly isGhost = false) {
    this.group.name = isGhost ? 'Ghost' : 'Player';
    const seeThrough = (opacity: number) => ({ transparent: true, opacity, depthWrite: false });
    this.bodyMaterial = isGhost
      ? new THREE.MeshBasicMaterial({ color: 0xdfe9ff, ...seeThrough(0.35) })
      : new THREE.MeshStandardMaterial({ color: 0x2456ff });
    this.visorMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      ...(isGhost ? seeThrough(0.6) : {}),
    });
    const body = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
    this.visor = new THREE.Mesh(this.visorGeometry, this.visorMaterial);
    this.shield = new THREE.Mesh(this.shieldGeometry, this.shieldMaterial);
    body.position.y = (PLAYER_HEIGHT / 2) * BLOCK_SIZE;
    this.shield.position.y = body.position.y;
    this.visor.position.set(0, (PLAYER_HEIGHT - 0.35) * BLOCK_SIZE, 0.22 * BLOCK_SIZE);
    this.group.add(body, this.visor, this.shield);
  }

  update(pose: PlayerPose, columns: number): void {
    const outward = this.isGhost ? GHOST_OUTWARD : OUTWARD;
    towerPosition(pose.x, pose.y, columns, outward, this.group.position);
    this.group.rotation.y = towerFacing(pose.x, columns);
    // Local +X points toward decreasing columns.
    this.visor.position.x = -pose.facing * 0.17 * BLOCK_SIZE;
    this.shield.visible = pose.shield;
    if (this.isGhost) return;
    this.bodyMaterial.color.setHex(
      pose.speedBoost ? 0xff7a1a : pose.jumpBoost ? 0xa83cff : 0x2456ff
    );
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const resource of [
      this.bodyGeometry,
      this.visorGeometry,
      this.shieldGeometry,
      this.bodyMaterial,
      this.visorMaterial,
      this.shieldMaterial,
    ]) {
      resource.dispose();
    }
  }
}
