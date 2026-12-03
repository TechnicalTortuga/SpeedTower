import { TICK_SECONDS } from '../player/tuning';

export interface LevelResult {
  seed: number;
  milliseconds: number;
  /** True when the level was paused, which keeps its time apart from clean ones. */
  paused: boolean;
}

const toMilliseconds = (ticks: number): number => Math.round(ticks * TICK_SECONDS * 1000);

/**
 * Timing and seed history of a run. Time counts simulation steps, so it stops
 * whenever the game does. After every spawn (a new run, a reset or the next level)
 * both clocks wait for `start`: GO for a new run, or the first movement after a
 * level reset or transition.
 */
export class RunTracker {
  startSeed = 0;
  seed = 0;
  previousSeed: number | null = null;
  level = 1;
  started = false;
  private levelTicks = 0;
  private runTicks = 0;
  private levelPaused = false;

  get levelMilliseconds(): number {
    return toMilliseconds(this.levelTicks);
  }

  get runMilliseconds(): number {
    return toMilliseconds(this.runTicks);
  }

  startRun(seed: number): void {
    // Seeds left without being played are forgotten, except when switching straight
    // back to the previous one, which swaps the two.
    if (seed !== this.seed && (this.runTicks > 0 || seed === this.previousSeed)) {
      this.previousSeed = this.seed;
    }
    this.startSeed = seed;
    this.seed = seed;
    this.level = 1;
    this.started = false;
    this.levelTicks = 0;
    this.runTicks = 0;
    this.levelPaused = false;
  }

  start(): void {
    this.started = true;
  }

  tick(): void {
    if (!this.started) return;
    this.levelTicks += 1;
    this.runTicks += 1;
  }

  pause(): void {
    if (this.started) this.levelPaused = true;
  }

  /** Zeroes the level clock and stops both. The run clock keeps the time already spent. */
  resetLevel(): void {
    this.started = false;
    this.levelTicks = 0;
    this.levelPaused = false;
  }

  completeLevel(): LevelResult {
    return { seed: this.seed, milliseconds: this.levelMilliseconds, paused: this.levelPaused };
  }

  beginNextLevel(seed: number): void {
    this.previousSeed = this.seed;
    this.seed = seed;
    this.level += 1;
    this.resetLevel();
  }
}
