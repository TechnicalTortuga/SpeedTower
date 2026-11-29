import { describe, expect, it } from 'vitest';
import { isAssignable, KeyBindings } from '../../player/keybindings';
import { keyState, overlapWarnings } from '../controls_panel';
import { KEY_CAPS, KEYBOARD_HEIGHT, KEYBOARD_WIDTH } from '../keyboard_layout';

describe('on-screen keyboard', () => {
  it('shows the default keys without any caps overlapping or overflowing', () => {
    const codes = KEY_CAPS.map((cap) => cap.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const key of ['KeyA', 'Space', 'ShiftRight', 'ArrowLeft', 'NumpadEnter']) {
      expect(codes).toContain(key);
      expect(isAssignable(key)).toBe(true);
    }
    for (const [index, a] of KEY_CAPS.entries()) {
      expect(a.x + a.width).toBeLessThanOrEqual(KEYBOARD_WIDTH);
      expect(a.y + a.height).toBeLessThanOrEqual(KEYBOARD_HEIGHT);
      for (const b of KEY_CAPS.slice(index + 1)) {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, `${a.code} and ${b.code}`).toBe(true);
      }
    }
  });

  it('colours keys by how many actions use them', () => {
    const bindings = new KeyBindings();
    expect(keyState(bindings, 'KeyP')).toBe('free');
    expect(keyState(bindings, 'Space')).toBe('assigned');
    expect(keyState(bindings, 'Tab')).toBe('locked');
    expect(overlapWarnings(bindings)).toEqual([]);
    bindings.assign('right', 1, 'KeyA');
    expect(keyState(bindings, 'KeyA')).toBe('overlap');
    expect(overlapWarnings(bindings)).toEqual([
      'A is shared by Move left, Move right. Left and right cancel out: only one takes effect.',
    ]);
  });
});
