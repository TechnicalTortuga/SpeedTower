/** Finite runs end at their seed's existing exit; endless runs chain generated stages. */
export type RunMode = 'finite' | 'endless';
export interface RunSpec { mode: RunMode; seed: number }
export const SYNTHWAVE_SEED = 1984;
export function isSynthwaveSeed(seed: number): boolean { return seed === SYNTHWAVE_SEED; }
export const CAMPAIGN_SEEDS = [
  { seed: 13327, name: 'The Old Keep' },
  { seed: 4242, name: 'The High Bastion' },
  { seed: 8675309, name: 'The Sky Citadel' },
  { seed: SYNTHWAVE_SEED, name: 'Neon Horizon' },
] as const;
export function runEnds(mode: RunMode, looping: boolean): boolean {
  return mode === 'finite' && !looping;
}
export function climbAltitude(level: number, localY: number, stageHeight: number): number {
  return (Math.max(1, level) - 1) * stageHeight + Math.max(0, localY);
}
