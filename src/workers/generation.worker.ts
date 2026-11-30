/** Builds levels off the main thread so preparing the next one never stalls play. */
import { nextSeed } from '../run/seeds';
import type { LevelRequest, LevelResponse } from '../shared/level_messages';
import { generateStage, StageGenerationError } from '../world/generator';

/** Derived seeds tried before giving up on a request. */
const MAX_SEEDS = 16;

function build(request: LevelRequest): LevelResponse {
  const { requestId, width, height } = request;
  let seed = request.seed;
  const startedAt = performance.now();

  for (let attempt = 0; attempt < MAX_SEEDS; attempt += 1) {
    try {
      const stage = generateStage(seed, { width, height });
      return {
        requestId,
        ok: true,
        seed,
        width: stage.width,
        height: stage.height,
        depth: stage.depth,
        voxels: stage.voxels,
        entities: stage.entities,
        generationMs: performance.now() - startedAt,
      };
    } catch (error) {
      if (!(error instanceof StageGenerationError)) throw error;
      seed = nextSeed(seed);
    }
  }
  return { requestId, ok: false, message: `No playable level near seed ${request.seed}.` };
}

self.onmessage = (event: MessageEvent<LevelRequest>): void => {
  let response: LevelResponse;
  try {
    response = build(event.data);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    response = { requestId: event.data.requestId, ok: false, message };
  }
  self.postMessage(response, { transfer: response.ok ? [response.voxels.buffer] : [] });
};
