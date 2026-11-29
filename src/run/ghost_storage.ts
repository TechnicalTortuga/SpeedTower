import { GHOST_SAMPLE_TICKS, MAX_GHOST_TICKS, type Ghost } from './ghost';
import { isSeed } from './seeds';

/** Bump with the run storage version: a ghost only fits the tower and movement it ran in. */
const INDEX_KEY = 'speedtower:v4:ghosts';
const ghostKey = (seed: number): string => `speedtower:v4:ghost:${seed}`;
/** Outdated ghosts, removed to free the space they take. */
const OLD_INDEX_KEY = 'speedtower:v3:ghosts';
const oldGhostKey = (seed: number): string => `speedtower:v3:ghost:${seed}`;
/** Ghosts kept; the ones set longest ago are dropped first. */
export const MAX_GHOSTS = 30;

export type GhostStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function parseJson(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const isIntegerList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => Number.isInteger(item));

/** A stored ghost, or null when anything about it is malformed. */
function parseGhost(raw: unknown): Ghost | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { ticks, path, climb } = raw as { ticks?: unknown; path?: unknown; climb?: unknown };
  if (typeof ticks !== 'number' || !Number.isInteger(ticks)) return null;
  if (ticks < 1 || ticks > MAX_GHOST_TICKS) return null;
  const positions = 1 + Math.ceil(ticks / GHOST_SAMPLE_TICKS);
  if (!isIntegerList(path) || path.length !== 2 * positions) return null;
  if (!isIntegerList(climb) || climb.length % 2 !== 0) return null;
  return { ticks, path, climb };
}

/**
 * The fastest recorded run of recent seeds, one entry per seed so that saving a run
 * writes little. Ghosts stay usable for the session when the browser refuses storage.
 */
export class GhostStorage {
  /** Seeds with a ghost, most recently set first. */
  private seeds: number[];
  /** Ghosts already read, so a level transition reads storage at most once per seed. */
  private readonly cache = new Map<number, Ghost | null>();

  constructor(private readonly store: GhostStore | null) {
    this.seeds = this.readIndex(INDEX_KEY);
    this.removeOutdated();
  }

  load(seed: number): Ghost | null {
    let ghost = this.cache.get(seed);
    if (ghost === undefined) {
      ghost = this.seeds.includes(seed) ? parseGhost(parseJson(this.read(ghostKey(seed)))) : null;
      this.cache.set(seed, ghost);
    }
    return ghost;
  }

  /** Keeps a run that is faster than the seed's ghost, and reports whether it did. */
  offer(seed: number, run: Ghost): boolean {
    const current = this.load(seed);
    if (current && current.ticks <= run.ticks) return false;

    this.cache.set(seed, run);
    this.seeds = [seed, ...this.seeds.filter((other) => other !== seed)];
    const dropped = this.seeds.splice(MAX_GHOSTS);
    for (const old of dropped) this.cache.delete(old);
    try {
      for (const old of dropped) this.store?.removeItem(ghostKey(old));
      this.store?.setItem(ghostKey(seed), JSON.stringify(run));
      this.store?.setItem(INDEX_KEY, JSON.stringify(this.seeds));
    } catch {
      // A full or blocked store keeps the ghost for this session only.
    }
    return true;
  }

  private readIndex(key: string): number[] {
    const index = parseJson(this.read(key));
    return Array.isArray(index) ? index.filter(isSeed).slice(0, MAX_GHOSTS) : [];
  }

  private removeOutdated(): void {
    const seeds = this.readIndex(OLD_INDEX_KEY);
    if (seeds.length === 0) return;
    try {
      for (const seed of seeds) this.store?.removeItem(oldGhostKey(seed));
      this.store?.removeItem(OLD_INDEX_KEY);
    } catch {
      // Leftover data only takes space.
    }
  }

  private read(key: string): string | null {
    try {
      return this.store?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
}
