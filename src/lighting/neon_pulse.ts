/** Shared by the themed core, solid geometry and ground-grid shaders. */
export const SYNTHWAVE_BEAT = { value: 0 };
export function setSynthwavePulse(pulse:number):void {
  SYNTHWAVE_BEAT.value=Number.isFinite(pulse)?Math.max(0,Math.min(1,pulse)):0;
}
