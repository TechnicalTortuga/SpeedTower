import { describe, expect, it } from 'vitest';
import { climbProgress } from '../height_bar';
import { formatHeight } from '../format_height';

describe('height bar', () => {
  it('measures the climb from the start to the exit, within bounds', () => {
    expect(climbProgress(1, 1, 69)).toBe(0);
    expect(climbProgress(35, 1, 69)).toBe(0.5);
    expect(climbProgress(80, 1, 69)).toBe(1);
    expect(climbProgress(0, 1, 69)).toBe(0);
  });
  it('labels gameplay height and scores in whole meters',()=>{
    expect(formatHeight(12.9)).toBe('12\u00a0m');
    expect(formatHeight(-1)).toBe('0\u00a0m');
    expect(formatHeight(120)).toBe('120\u00a0m');
  });
});
