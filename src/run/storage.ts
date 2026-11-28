import type { LevelResult } from './run_tracker';
import { isSeed } from './seeds';

/** Bump the version when generation or movement changes make old times incomparable. */
const STORAGE_KEY = 'speedtower:v1';
const MAX_SAVED_SEEDS = 50;

export interface BestTimes {
  clean?: number;
  paused?: number;
}

interface StoredData {
  saved: number[];
  best: Record<string, BestTimes>;
}

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Reads stored data, dropping anything malformed. */
function parse(text: string | null): StoredData {
  const data: StoredData = { saved: [], best: {} };
  if (!text) return data;

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return data;
  }
  if (typeof raw !== 'object' || raw === null) return data;
  const { saved, best } = raw as { saved?: unknown; best?: unknown };

  if (Array.isArray(saved)) data.saved = saved.filter(isSeed).slice(0, MAX_SAVED_SEEDS);
  if (typeof best === 'object' && best !== null) {
    for (const [seed, times] of Object.entries(best)) {
      if (typeof times !== 'object' || times === null) continue;
      const { clean, paused } = times as BestTimes;
      data.best[seed] = {
        ...(isTime(clean) ? { clean } : {}),
        ...(isTime(paused) ? { paused } : {}),
      };
    }
  }
  return data;
}

/**
 * Saved seeds and best level times. Everything stays usable for the session when
 * the browser refuses to store it; writes report that by returning false.
 */
export class RunStorage {
  private readonly data: StoredData;

  constructor(private readonly store: KeyValueStore | null) {
    let text: string | null = null;
    try {
      text = store?.getItem(STORAGE_KEY) ?? null;
    } catch {
      // Storage can be blocked entirely; start empty.
    }
    this.data = parse(text);
  }

  get savedSeeds(): readonly number[] {
    return this.data.saved;
  }

  bestTimes(seed: number): BestTimes {
    return this.data.best[seed] ?? {};
  }

  /** Newest first; saving an existing seed moves it to the top. */
  saveSeed(seed: number): boolean {
    this.data.saved = [seed, ...this.data.saved.filter((other) => other !== seed)].slice(
      0,
      MAX_SAVED_SEEDS
    );
    return this.write();
  }

  removeSeed(seed: number): boolean {
    this.data.saved = this.data.saved.filter((other) => other !== seed);
    return this.write();
  }

  /** Records a finished level and reports whether it is a new best in its category. */
  recordTime(result: LevelResult): { isBest: boolean; stored: boolean } {
    const category = result.paused ? 'paused' : 'clean';
    const times = this.bestTimes(result.seed);
    const previous = times[category];
    if (previous !== undefined && previous <= result.milliseconds) {
      return { isBest: false, stored: true };
    }
    this.data.best[result.seed] = { ...times, [category]: result.milliseconds };
    return { isBest: true, stored: this.write() };
  }

  private write(): boolean {
    if (!this.store) return false;
    try {
      this.store.setItem(STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }
}
