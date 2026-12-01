/** Finite runs end at their seed's exit; endless runs stream one continuous tower. */
export type RunMode = 'finite' | 'endless';
export type EndlessTheme = 'classic' | 'lava' | 'synthwave';
export interface RunSpec { mode: RunMode; seed: number; theme?: EndlessTheme }
export const ENDLESS_THEMES = [
  { theme:'classic', name:'Classic Ascent', description:'Infinite stone tower.' },
  { theme:'lava', name:'Inferno Basin', description:'Rising lava and swinging hazards.' },
  { theme:'synthwave', name:'Neon Horizon', description:'Infinite climb to the neon matrix.' },
] as const;
export interface EndlessResult { theme:EndlessTheme; seed:number; height:number; best:number; newBest:boolean; reason:string }
export const LAVA_RISE_BLOCKS_PER_SECOND=.75;
/** No grace period: the surface rises immediately once the level is ready. */
export function lavaHeight(milliseconds:number):number {return -3+Math.max(0,milliseconds)/1000*LAVA_RISE_BLOCKS_PER_SECOND;}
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
