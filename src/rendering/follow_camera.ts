import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { towerPosition } from './level_view';

/** Rows visible from top to bottom at the player's depth. */
const VISIBLE_ROWS = [12, 18, 26] as const;
/** Rows the view is centred above the player's feet, to show what comes next. */
const LOOK_AHEAD_ROWS = 2;
const VERTICAL_RESPONSE = 12;

/** Side view that keeps the player centred around the tower and eases vertically. */
export class FollowCamera {
  private height: number | null = null;
  private zoomIndex = 1;
  private readonly target = new THREE.Vector3();

  get zoomLabel(): string { return ['Close', 'Standard', 'Wide'][this.zoomIndex]!; }
  zoomIn(): void { this.zoomIndex = Math.max(0, this.zoomIndex - 1); }
  zoomOut(): void { this.zoomIndex = Math.min(VISIBLE_ROWS.length - 1, this.zoomIndex + 1); }

  /** Makes the next update jump straight to the player. */
  snap(): void {
    this.height = null;
  }

  update(
    camera: THREE.PerspectiveCamera,
    x: number,
    y: number,
    columns: number,
    seconds: number
  ): void {
    const goal = y + LOOK_AHEAD_ROWS;
    this.height =
      this.height === null
        ? goal
        : this.height + (goal - this.height) * (1 - Math.exp(-VERTICAL_RESPONSE * seconds));

    const halfView = THREE.MathUtils.degToRad(camera.fov / 2);
    const distance = ((VISIBLE_ROWS[this.zoomIndex]! / 2) * BLOCK_SIZE) / Math.tan(halfView);
    towerPosition(x, this.height, columns, distance / BLOCK_SIZE, camera.position);
    camera.lookAt(towerPosition(x, this.height, columns, 0, this.target));
  }
}
