import type { LevelResult } from './run_tracker';
import { isSeed } from './seeds';
import type { EndlessTheme } from './modes';

/** Bump the version when generation or movement changes make old times incomparable. */
const STORAGE_KEY = 'speedtower:v4';
/** Earlier data, newest first. Its seeds and settings are still wanted; its times are not. */
const PREVIOUS_KEYS = ['speedtower:v3', 'speedtower:v2', 'speedtower:v1'];
const MAX_SAVED_SEEDS = 50;

export interface BestTimes {
  clean?: number;
  paused?: number;
}

export interface FastestTime {
  seed: number;
  milliseconds: number;
}

interface StoredData {
  saved: number[];
  best: Record<string, BestTimes>;
  /** Whether the ghost of the best run is shown. */
  ghost: boolean;
  /** Whether finishing a seeded tower flows straight into the next one. */
  instantNext: boolean;
  heights: Partial<Record<EndlessTheme,{height:number;seed:number}>>;
}

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Reads stored data, dropping anything malformed. */
function parse(text: string | null): StoredData {
  const data: StoredData = { saved: [], best: {}, ghost: true, instantNext: false, heights:{} };
  if (!text) return data;

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return data;
  }
  if (typeof raw !== 'object' || raw === null) return data;
  const { saved, best, ghost, instantNext, heights } = raw as { saved?: unknown; best?: unknown; ghost?: unknown; instantNext?: unknown; heights?:unknown };

  data.ghost = ghost !== false;
  data.instantNext = instantNext === true;
  if(typeof heights==='object' && heights!==null){
    for(const theme of ['classic','lava','synthwave'] as const){
      const r=(heights as Record<string,unknown>)[theme];
      if(r&&typeof r==='object'){
        const {height,seed}=r as {height:unknown;seed:unknown};
        if(isTime(height)&&isSeed(seed))data.heights[theme]={height:Math.floor(height),seed};
      }
    }
  }
  if (Array.isArray(saved)) data.saved = saved.filter(isSeed).slice(0, MAX_SAVED_SEEDS);
  if (typeof best === 'object' && best !== null) {
    for (const [seed, times] of Object.entries(best)) {
      if (!isSeed(Number(seed)) || typeof times !== 'object' || times === null) continue;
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
  /** Clean times across all seeds, fastest first; rebuilt after a new time. */
  private ranking: FastestTime[] | null = null;

  constructor(private readonly store: KeyValueStore | null) {
    let current: string | null = null;
    let previous: string | null = null;
    try {
      current = store?.getItem(STORAGE_KEY) ?? null;
      for (const key of PREVIOUS_KEYS) {
        if (current === null) previous ??= store?.getItem(key) ?? null;
      }
    } catch {
      // Storage can be blocked entirely; start empty.
    }
    this.data = current === null ? { ...parse(previous), best: {} } : parse(current);
  }

  bestHeight(theme:EndlessTheme):number {return this.data.heights[theme]?.height??0;}
  recordHeight(theme:EndlessTheme,height:number,seed:number):boolean {
    if(!isTime(height)||!isSeed(seed))return false;
    height=Math.floor(height);
    if(height<=this.bestHeight(theme))return false;
    this.data.heights[theme]={height,seed};this.write();return true;
  }

  get savedSeeds(): readonly number[] {
    return this.data.saved;
  }

  get ghostEnabled(): boolean {
    return this.data.ghost;
  }

  setGhostEnabled(enabled: boolean): boolean {
    this.data.ghost = enabled;
    return this.write();
  }

  get autoAdvance(): boolean {
    return this.data.instantNext;
  }

  setAutoAdvance(enabled: boolean): boolean {
    this.data.instantNext = enabled;
    return this.write();
  }

  bestTimes(seed: number): BestTimes {
    return this.data.best[seed] ?? {};
  }

  /** The quickest unpaused level times of any seed. */
  fastest(limit: number): readonly FastestTime[] {
    this.ranking ??= Object.entries(this.data.best)
      .flatMap(([seed, { clean }]) =>
        clean === undefined ? [] : [{ seed: Number(seed), milliseconds: clean }]
      )
      .sort((a, b) => a.milliseconds - b.milliseconds);
    return this.ranking.slice(0, limit);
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

  /**
   * Records a finished level and reports whether it beat the seed's best in its
   * category, and whether it is now the fastest clean time of any seed.
   */
  recordTime(result: LevelResult): { isBest: boolean; isOverall: boolean; stored: boolean } {
    const category = result.paused ? 'paused' : 'clean';
    const times = this.bestTimes(result.seed);
    const previous = times[category];
    if (previous !== undefined && previous <= result.milliseconds) {
      return { isBest: false, isOverall: false, stored: true };
    }
    const overall = this.fastest(1)[0];
    const isOverall =
      !result.paused && (!overall || result.milliseconds < overall.milliseconds);
    this.data.best[result.seed] = { ...times, [category]: result.milliseconds };
    this.ranking = null;
    return { isBest: true, isOverall, stored: this.write() };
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
