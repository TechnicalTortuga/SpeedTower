/** Beat metadata for Alexandru's 120-second, 144 BPM Neon Horizon track.
 * Offset measured from decoded bass transients. Every digit is the relative attack
 * strength (0–9) of one quarter-note; quieter sections and the intro pulse less.
 * The intro's first full-arrangement beat is 32 (~13.37 s), the return is 224.
 */
export const NEON_BPM = 144;
export const NEON_BEAT_SECONDS = 60 / NEON_BPM;
export const NEON_BEAT_OFFSET = .04;
const ATTACK = .036;
const RELEASE = .19;
const BEAT_STRENGTHS =
  '03030303030303030303030303030303' +
  '85231645362513161838295924552529' +
  '68342638274909473338443534253646' +
  '47587576448656675566464834496655' +
  '64764536582635893957355687773968' +
  '37978798789877878786767796678975' +
  '10102011011010003001012000011011' +
  '87756889865788856678866778866776' +
  '10100120000010100020100210100020';

function smooth(t:number):number {
  const x=Math.max(0,Math.min(1,t));
  return x*x*(3-2*x);
}

/** Smooth, bounded pulse derived from media time, not game elapsed time or frame count. */
export function neonBeatPulse(seconds:number):number {
  if(!Number.isFinite(seconds) || seconds<0)return 0;
  const relative=seconds-NEON_BEAT_OFFSET;
  const beat=Math.floor((relative+ATTACK)/NEON_BEAT_SECONDS);
  if(beat<0 || beat>=BEAT_STRENGTHS.length)return 0;
  const phase=relative-beat*NEON_BEAT_SECONDS;
  const envelope=phase<=0?smooth((phase+ATTACK)/ATTACK):1-smooth(phase/RELEASE);
  return (Number(BEAT_STRENGTHS[beat])/9)*envelope;
}
