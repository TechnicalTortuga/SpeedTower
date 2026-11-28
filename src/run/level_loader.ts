import type { LevelRequest, LevelResponse } from '../shared/level_messages';
import { VoxelStage } from '../world/stage';

export interface Level {
  seed: number;
  stage: VoxelStage;
  generationMs: number;
}

export class LevelLoadError extends Error {
  override readonly name = 'LevelLoadError';
}

interface Pending {
  resolve(level: Level): void;
  reject(error: LevelLoadError): void;
}

/** Requests levels from the generation worker. */
export class LevelLoader {
  private worker: Worker | null = null;
  private readonly pending = new Map<number, Pending>();
  private requestId = 0;

  constructor(
    private readonly width: number,
    private readonly height: number
  ) {}

  load(seed: number): Promise<Level> {
    const worker = this.worker ?? this.startWorker();
    this.requestId += 1;
    const request: LevelRequest = {
      requestId: this.requestId,
      seed,
      width: this.width,
      height: this.height,
    };
    return new Promise((resolve, reject) => {
      this.pending.set(request.requestId, { resolve, reject });
      worker.postMessage(request);
    });
  }

  dispose(): void {
    this.fail('The level loader was closed.');
  }

  private startWorker(): Worker {
    const worker = new Worker(new URL('../workers/generation.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<LevelResponse>) => this.receive(event.data);
    worker.onerror = () => this.fail('The level generator stopped unexpectedly.');
    this.worker = worker;
    return worker;
  }

  private receive(response: LevelResponse): void {
    const request = this.pending.get(response.requestId);
    if (!request) return;
    this.pending.delete(response.requestId);

    if (!response.ok) {
      request.reject(new LevelLoadError(response.message));
      return;
    }
    const stage = new VoxelStage(0, response.width, response.height, response.depth);
    stage.voxels.set(response.voxels);
    stage.entities.push(...response.entities);
    request.resolve({ seed: response.seed, stage, generationMs: response.generationMs });
  }

  /** Stops the worker and rejects open requests; the next load starts a new one. */
  private fail(message: string): void {
    this.worker?.terminate();
    this.worker = null;
    for (const request of this.pending.values()) request.reject(new LevelLoadError(message));
    this.pending.clear();
  }
}
