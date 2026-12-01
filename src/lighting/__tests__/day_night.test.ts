import { describe, expect, it } from 'vitest';
import { sampleTitleCycle, TITLE_CYCLE_SECONDS } from '../day_night';

describe('title scene day and night', () => {
  it('has a dark blue night, brighter daylight and a sunset palette', () => {
    const day=sampleTitleCycle(TITLE_CYCLE_SECONDS*.34);
    const sunset=sampleTitleCycle(TITLE_CYCLE_SECONDS*.49);
    const night=sampleTitleCycle(TITLE_CYCLE_SECONDS*.78);
    expect(night.night).toBeCloseTo(1);
    expect(night.high.z).toBeGreaterThan(night.high.x);
    expect(night.high.z).toBeLessThan(.15);
    expect(day.sunStrength).toBeGreaterThan(night.sunStrength);
    expect(sunset.low.x).toBeGreaterThan(sunset.low.z);
    expect(day.sunDirection.distanceTo(sunset.sunDirection)).toBeGreaterThan(.1);
  });
  it('lets the sun set below the horizon and the weaker moon rise in its place', () => {
    const at=(phase:number)=>sampleTitleCycle(TITLE_CYCLE_SECONDS*phase);
    const before=at(.46), after=at(.54), day=at(.25), night=at(.75);
    expect(before.sunDirection.y).toBeGreaterThan(0);
    expect(after.sunDirection.y).toBeLessThan(0);
    expect(after.moonDirection.y).toBeGreaterThan(0);
    expect(day.moonDirection.y).toBeLessThan(0);
    expect(day.sunShadowStrength).toBeGreaterThan(.8);
    expect(night.sunStrength).toBe(0);
    expect(night.sunShadowStrength).toBe(0);
    expect(night.moonStrength).toBeGreaterThan(0);
    expect(night.moonStrength).toBeLessThan(day.sunStrength*.1);
    expect(at(.96).moonDirection.y).toBeGreaterThan(0);
    expect(at(.04).moonDirection.y).toBeLessThan(0);
  });
  it('wraps cleanly at the end of the cycle', () => {
    const start=sampleTitleCycle(0), end=sampleTitleCycle(TITLE_CYCLE_SECONDS);
    expect(start.low.toArray()).toEqual(end.low.toArray());
    expect(start.sunDirection.toArray()).toEqual(end.sunDirection.toArray());
  });
});
