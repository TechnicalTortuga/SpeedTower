/** Messages between the game and the level generation worker. */
import type { EntitySpawn } from '../world/stage';

export interface LevelRequest {
  requestId: number;
  seed: number;
  width: number;
  height: number;
}

export type LevelResponse =
  | {
      requestId: number;
      ok: true;
      /** Seed that was built; differs from the request when that seed had no route. */
      seed: number;
      width: number;
      height: number;
      depth: number;
      voxels: Uint8Array;
      entities: EntitySpawn[];
    }
  | { requestId: number; ok: false; message: string };
