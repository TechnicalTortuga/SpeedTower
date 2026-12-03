import { describe, expect, it } from 'vitest';
import { formatEventMessage } from '../hud';

describe('gameplay event notices', () => {
  it('capitalizes each word and adds a single exclamation mark', () => {
    expect(formatEventMessage('speed boost collected')).toBe('Speed Boost Collected!');
    expect(formatEventMessage('Shield broke — briefly invincible')).toBe('Shield Broke — Briefly Invincible!');
    expect(formatEventMessage('New all-time best!')).toBe('New All-Time Best!');
    expect(formatEventMessage('Boost slots full — use Q or E')).toBe('Boost Slots Full — Use Q Or E!');
  });
  it('preserves seed numbers and timings and leaves empty notices empty', () => {
    expect(formatEventMessage('Seed 13327 saved.')).toBe('Seed 13327 Saved!');
    expect(formatEventMessage('Level 1: 00:12.345')).toBe('Level 1: 00:12.345!');
    expect(formatEventMessage('  ')).toBe('');
  });
});
