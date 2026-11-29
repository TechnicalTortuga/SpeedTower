/** A full-size US keyboard, measured in key units. */

export interface KeyCap {
  code: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const KEYBOARD_WIDTH = 22.5;
export const KEYBOARD_HEIGHT = 6.25;

/** A key as [code, label, width, height], or a number for an empty gap. */
type Entry = readonly [string, string, number?, number?] | number;

const letters = (text: string): Entry[] =>
  [...text].map((letter) => [`Key${letter}`, letter] as const);

const numpad = (...digits: number[]): Entry[] =>
  digits.map((digit) => [`Numpad${digit}`, String(digit)] as const);

const functionKeys = (first: number): Entry[] =>
  [0, 1, 2, 3].map((step) => [`F${first + step}`, `F${first + step}`] as const);

/** Each row's distance from the top, then its keys from left to right. */
const ROWS: readonly (readonly [number, readonly Entry[]])[] = [
  [
    0,
    [
      ['Escape', 'Esc'],
      1,
      ...functionKeys(1),
      0.5,
      ...functionKeys(5),
      0.5,
      ...functionKeys(9),
      0.25,
      ['PrintScreen', 'PrtSc'],
      ['ScrollLock', 'ScrLk'],
      ['Pause', 'Pause'],
    ],
  ],
  [
    1.25,
    [
      ['Backquote', '`'],
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [`Digit${n}`, String(n)] as const),
      ['Minus', '-'],
      ['Equal', '='],
      ['Backspace', 'Backspace', 2],
      0.25,
      ['Insert', 'Ins'],
      ['Home', 'Home'],
      ['PageUp', 'PgUp'],
      0.25,
      ['NumLock', 'Num'],
      ['NumpadDivide', '/'],
      ['NumpadMultiply', '*'],
      ['NumpadSubtract', '-'],
    ],
  ],
  [
    2.25,
    [
      ['Tab', 'Tab', 1.5],
      ...letters('QWERTYUIOP'),
      ['BracketLeft', '['],
      ['BracketRight', ']'],
      ['Backslash', '\\', 1.5],
      0.25,
      ['Delete', 'Del'],
      ['End', 'End'],
      ['PageDown', 'PgDn'],
      0.25,
      ...numpad(7, 8, 9),
      ['NumpadAdd', '+', 1, 2],
    ],
  ],
  [
    3.25,
    [
      ['CapsLock', 'Caps', 1.75],
      ...letters('ASDFGHJKL'),
      ['Semicolon', ';'],
      ['Quote', "'"],
      ['Enter', 'Enter', 2.25],
      3.5,
      ...numpad(4, 5, 6),
    ],
  ],
  [
    4.25,
    [
      ['ShiftLeft', 'Shift', 2.25],
      ...letters('ZXCVBNM'),
      ['Comma', ','],
      ['Period', '.'],
      ['Slash', '/'],
      ['ShiftRight', 'Shift', 2.75],
      1.25,
      ['ArrowUp', '↑'],
      1.25,
      ...numpad(1, 2, 3),
      ['NumpadEnter', 'Enter', 1, 2],
    ],
  ],
  [
    5.25,
    [
      ['ControlLeft', 'Ctrl', 1.25],
      ['MetaLeft', 'Win', 1.25],
      ['AltLeft', 'Alt', 1.25],
      ['Space', 'Space', 6.25],
      ['AltRight', 'Alt', 1.25],
      ['MetaRight', 'Win', 1.25],
      ['ContextMenu', 'Menu', 1.25],
      ['ControlRight', 'Ctrl', 1.25],
      0.25,
      ['ArrowLeft', '←'],
      ['ArrowDown', '↓'],
      ['ArrowRight', '→'],
      0.25,
      ['Numpad0', '0', 2],
      ['NumpadDecimal', '.'],
    ],
  ],
];

export const KEY_CAPS: readonly KeyCap[] = ROWS.flatMap(([y, entries]) => {
  const caps: KeyCap[] = [];
  let x = 0;
  for (const entry of entries) {
    if (typeof entry === 'number') {
      x += entry;
      continue;
    }
    const [code, label, width = 1, height = 1] = entry;
    caps.push({ code, label, x, y, width, height });
    x += width;
  }
  return caps;
});
