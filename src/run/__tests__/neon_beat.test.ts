import { describe, expect, it } from 'vitest';
import { NEON_BEAT_OFFSET, NEON_BEAT_SECONDS, NEON_BPM, neonBeatPulse } from '../neon_beat';

const at=(beat:number)=>NEON_BEAT_OFFSET+beat*NEON_BEAT_SECONDS;
describe('Neon Horizon beat envelope',()=>{
  it('follows the measured 144 BPM kick grid and main entry',()=>{
    expect(NEON_BPM).toBe(144);
    expect(NEON_BEAT_SECONDS).toBeCloseTo(0.416667);
    expect(neonBeatPulse(at(1))).toBeGreaterThan(.2);
    expect(neonBeatPulse(at(2))).toBe(0);
    expect(neonBeatPulse(at(32))).toBeGreaterThan(.85);
    expect(neonBeatPulse(at(32)+.10)).toBeLessThan(neonBeatPulse(at(32)));
    expect(neonBeatPulse(at(32)+.24)).toBe(0);
    expect(neonBeatPulse(at(224))).toBeGreaterThan(.85);
  });
  it('is quiet with the breakdown, outro and invalid clock values',()=>{
    expect(neonBeatPulse(at(192))).toBeLessThan(.3);
    expect(neonBeatPulse(at(272))).toBeLessThan(.3);
    expect(neonBeatPulse(-1)).toBe(0);
    expect(neonBeatPulse(NaN)).toBe(0);
    expect(neonBeatPulse(120.03)).toBe(0);
  });
  it('stays bounded over the full soundtrack and resets naturally on a media loop',()=>{
    for(let t=0;t<120.04;t+=.007){
      const pulse=neonBeatPulse(t);
      expect(pulse).toBeGreaterThanOrEqual(0);
      expect(pulse).toBeLessThanOrEqual(1);
    }
    expect(neonBeatPulse(at(1))).toBeCloseTo(1/3);
  });
});
