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
    expect(day.strength).toBeGreaterThan(night.strength);
    expect(sunset.low.x).toBeGreaterThan(sunset.low.z);
    expect(day.direction.distanceTo(sunset.direction)).toBeGreaterThan(.1);
  });
  it('wraps cleanly at the end of the cycle', () => {
    const start=sampleTitleCycle(0), end=sampleTitleCycle(TITLE_CYCLE_SECONDS);
    expect(start.low.toArray()).toEqual(end.low.toArray());
    expect(start.direction.toArray()).toEqual(end.direction.toArray());
  });
});
