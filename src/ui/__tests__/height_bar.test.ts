import { describe, expect, it } from 'vitest';
import { climbProgress } from '../height_bar';

describe('height bar', () => {
  it('measures the climb from the start to the exit, within bounds', () => {
    expect(climbProgress(1, 1, 69)).toBe(0);
    expect(climbProgress(35, 1, 69)).toBe(0.5);
    expect(climbProgress(80, 1, 69)).toBe(1);
    expect(climbProgress(0, 1, 69)).toBe(0);
  });
});
