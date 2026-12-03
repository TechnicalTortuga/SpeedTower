/**
 * Which keys perform each game action. Keys are identified by physical position
 * (`KeyboardEvent.code`). A key may serve several actions, which then all respond.
 */

export const GAME_ACTIONS = [
  { id: 'left', label: 'Move left', short: 'Left', defaults: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Move right', short: 'Right', defaults: ['KeyD', 'ArrowRight'] },
  { id: 'up', label: 'Climb up', short: 'Up', defaults: ['KeyW', 'ArrowUp'] },
  {
    id: 'down',
    label: 'Down / drop / fast fall',
    short: 'Down',
    defaults: ['KeyS', 'ArrowDown'],
  },
  { id: 'jump', label: 'Jump', short: 'Jump', defaults: ['Space', null] },
  { id: 'sprint', label: 'Sprint', short: 'Sprint', defaults: ['ShiftLeft', 'ShiftRight'] },
  { id: 'slide', label: 'Slide', short: 'Slide', defaults: ['KeyC', 'AltLeft'] },
  { id: 'zoomOut', label: 'Zoom out', short: 'Zoom out', defaults: ['BracketLeft', null] },
  { id: 'zoomIn', label: 'Zoom in', short: 'Zoom in', defaults: ['BracketRight', null] },
  { id: 'boost1', label: 'Use first boost', short: 'Boost 1', defaults: ['KeyQ', null] },
  { id: 'boost2', label: 'Use second boost', short: 'Boost 2', defaults: ['KeyE', null] },
  { id: 'reset', label: 'Reset level', short: 'Reset', defaults: ['KeyR', null] },
  { id: 'loop', label: 'Loop current seed', short: 'Loop', defaults: ['KeyL', null] },
  { id: 'ghost', label: 'Show or hide ghost', short: 'Ghost', defaults: ['KeyG', null] },
] as const;

export type Action = (typeof GAME_ACTIONS)[number]['id'];
export type Slot = 0 | 1;
export const SLOTS: readonly Slot[] = [0, 1];

/** Keys with a permanent job. */
export const FIXED_KEYS: ReadonlyMap<string, string> = new Map([
  ['Escape', 'Pause'],
  ['F3', 'Stats'],
]);

/**
 * Everything else is left alone: modifiers that trigger browser shortcuts, function
 * keys, Tab for menu navigation, lock keys, and Backspace, which empties a slot.
 */
const ASSIGNABLE =
  /^(Key[A-Z]|Digit\d|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal|Enter)|Arrow(Up|Down|Left|Right)|(Shift|Alt)(Left|Right)|Space|Enter|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End|Page(Up|Down))$/;

export const isAssignable = (code: string): boolean => ASSIGNABLE.test(code);

const KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'L Shift',
  ShiftRight: 'R Shift',
  AltLeft: 'L Alt/Option',
  AltRight: 'R Alt/Option',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  NumpadEnter: 'Num Enter',
};

/** A key's name as printed on a US keyboard. */
export function keyName(code: string): string {
  return KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}

/** Raised when a key that cannot be bound is assigned. */
export class InvalidKeyError extends Error {
  override readonly name = 'InvalidKeyError';
}

export type BindingStore = Pick<Storage, 'getItem' | 'setItem'>;
type Binding = [string | null, string | null];

const STORAGE_KEY = 'speedtower:keys:v1';

const defaultBinding = (action: Action): Binding => {
  const [first, second] = GAME_ACTIONS.find(({ id }) => id === action)!.defaults;
  return [first, second];
};

function isBinding(value: unknown): value is Binding {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [first, second] = value as unknown[];
  const valid = (key: unknown): boolean =>
    key === null || (typeof key === 'string' && isAssignable(key));
  return valid(first) && valid(second) && (first === null || first !== second);
}

/**
 * The player's two key slots per action. Changes stay in effect for the session when
 * the browser refuses to store them; writes report that by returning false.
 */
export class KeyBindings {
  private readonly bindings = new Map<Action, Binding>();

  constructor(private readonly store: BindingStore | null = null) {
    let saved: Record<string, unknown> = {};
    try {
      const raw: unknown = JSON.parse(store?.getItem(STORAGE_KEY) ?? 'null');
      if (typeof raw === 'object' && raw !== null) saved = raw as Record<string, unknown>;
    } catch {
      // Blocked or malformed storage leaves the defaults.
    }
    for (const { id } of GAME_ACTIONS) {
      const binding = saved[id];
      this.bindings.set(id, isBinding(binding) ? [binding[0], binding[1]] : defaultBinding(id));
    }
  }

  keyAt(action: Action, slot: Slot): string | null {
    return this.bindings.get(action)![slot];
  }

  keysFor(action: Action): string[] {
    return this.bindings.get(action)!.filter((key) => key !== null);
  }

  actionsFor(code: string): Action[] {
    return GAME_ACTIONS.filter(({ id }) => this.bindings.get(id)!.includes(code)).map(
      ({ id }) => id
    );
  }

  /** All of an action's keys, such as "A/←". */
  label(action: Action): string {
    const keys = this.keysFor(action);
    if (keys.includes('ShiftLeft') && keys.includes('ShiftRight') && keys.length === 2) {
      return 'Shift';
    }
    return keys.map(keyName).join('/') || 'unassigned';
  }

  /** One name for an action in tight spaces: its first key. */
  short(action: Action): string {
    const label = this.label(action);
    if (label === 'Shift') return label;
    const first = this.keysFor(action)[0];
    return first === undefined ? '—' : keyName(first);
  }

  assign(action: Action, slot: Slot, code: string): boolean {
    if (!isAssignable(code)) throw new InvalidKeyError(`${keyName(code)} cannot be assigned.`);
    const binding = this.bindings.get(action)!;
    const other = slot === 0 ? 1 : 0;
    // An action holds a key once, so assigning it again moves it between slots.
    if (binding[other] === code) binding[other] = null;
    binding[slot] = code;
    return this.write();
  }

  clear(action: Action, slot: Slot): boolean {
    this.bindings.get(action)![slot] = null;
    return this.write();
  }

  reset(): boolean {
    for (const { id } of GAME_ACTIONS) this.bindings.set(id, defaultBinding(id));
    return this.write();
  }

  private write(): boolean {
    if (!this.store) return false;
    try {
      this.store.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.bindings)));
      return true;
    } catch {
      return false;
    }
  }
}
