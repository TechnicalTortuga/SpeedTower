import type { KeyInterceptor } from '../player/input';
import {
  FIXED_KEYS,
  GAME_ACTIONS,
  isAssignable,
  keyName,
  SLOTS,
  type Action,
  type KeyBindings,
  type Slot,
} from '../player/keybindings';
import { button, create } from './dom';
import { KEY_CAPS, KEYBOARD_HEIGHT, KEYBOARD_WIDTH, type KeyCap } from './keyboard_layout';

export type KeyState = 'free' | 'assigned' | 'overlap' | 'locked';

const LEGEND: readonly [KeyState, string][] = [
  ['free', 'Available'],
  ['assigned', 'Assigned'],
  ['overlap', 'Shared by several actions'],
  ['locked', "Can't be assigned"],
];

/** Action names that fit on a key before the rest are counted instead. */
const NAMES_ON_KEY = 2;
const SELECT_HINT = 'Select a slot to change it, or click a key to see what it does.';

export function keyState(bindings: KeyBindings, code: string): KeyState {
  if (!isAssignable(code)) return 'locked';
  const count = bindings.actionsFor(code).length;
  return count === 0 ? 'free' : count === 1 ? 'assigned' : 'overlap';
}

const actionNamed = (action: Action) => GAME_ACTIONS.find(({ id }) => id === action)!;

function actionList(actions: readonly Action[]): string {
  return actions.map((action) => actionNamed(action).label).join(', ');
}

/** One line for every key that serves several actions. */
export function overlapWarnings(bindings: KeyBindings): string[] {
  return KEY_CAPS.filter(({ code }) => keyState(bindings, code) === 'overlap').map(
    ({ code }) => {
      const actions = bindings.actionsFor(code);
      const opposed = actions.includes('left') && actions.includes('right');
      const note = opposed ? ' Left and right cancel out: only one takes effect.' : '';
      return `${keyName(code)} is shared by ${actionList(actions)}.${note}`;
    }
  );
}

interface Selection {
  action: Action;
  slot: Slot;
}

/** The controls screen: an on-screen keyboard and two key slots per action. */
export class ControlsPanel {
  private readonly root = document.createElement('div');
  /** The slot waiting for a key. */
  private selected: Selection | null = null;
  private message = SELECT_HINT;
  private onBack: () => void = () => {};

  constructor(
    private readonly bindings: KeyBindings,
    private readonly input: { intercept(interceptor: KeyInterceptor | null): void },
    private readonly onChange: () => void = () => {}
  ) {
    this.root.className = 'controls';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Controls');
  }

  open(parent: HTMLElement, onBack: () => void): void {
    this.onBack = onBack;
    parent.appendChild(this.root);
    this.render();
  }

  /** Stops waiting for a key and hands the keyboard back to the game. */
  close(): void {
    this.select(null);
    this.message = SELECT_HINT;
    this.root.remove();
  }

  private select(selection: Selection | null): void {
    this.selected = selection;
    this.input.intercept(selection ? (code) => this.capture(code) : null);
  }

  /** A physical key press while a slot is waiting. */
  private capture(code: string): boolean {
    const selection = this.selected;
    if (!selection) return false;
    if (code === 'Escape') {
      this.finish(selection, 'Unchanged.');
      return true;
    }
    if (code === 'Backspace') {
      const stored = this.bindings.clear(selection.action, selection.slot);
      this.changed(selection, `${actionNamed(selection.action).label}: slot emptied.`, stored);
      return true;
    }
    this.choose(code);
    // Keys that cannot be assigned keep their usual browser behavior.
    return isAssignable(code);
  }

  /** A key picked for the waiting slot, by pressing or clicking it. */
  private choose(code: string): void {
    const selection = this.selected;
    if (!selection) return;
    if (!isAssignable(code)) {
      this.message = `${keyName(code)} can't be assigned. Choose another key.`;
      this.render(selection);
      return;
    }
    const stored = this.bindings.assign(selection.action, selection.slot, code);
    const others = this.bindings.actionsFor(code).filter((other) => other !== selection.action);
    const shared = others.length > 0 ? ` It also does: ${actionList(others)}.` : '';
    const label = actionNamed(selection.action).label;
    this.changed(selection, `${label} set to ${keyName(code)}.${shared}`, stored);
  }

  private changed(selection: Selection, message: string, stored: boolean): void {
    this.onChange();
    this.finish(selection, stored ? message : `${message} Not saved: storage is unavailable.`);
  }

  private finish(selection: Selection, message: string): void {
    this.select(null);
    this.message = message;
    this.render(selection);
  }

  private describe(code: string): string {
    const fixed = FIXED_KEYS.get(code);
    if (fixed) return `${keyName(code)} always does: ${fixed}.`;
    if (!isAssignable(code)) return `${keyName(code)} can't be assigned.`;
    const actions = this.bindings.actionsFor(code);
    return actions.length === 0
      ? `${keyName(code)} is available.`
      : `${keyName(code)} does: ${actionList(actions)}.`;
  }

  /** Rebuilds the screen, returning focus to the `focus` slot when given. */
  private render(focus: Selection | null = null): void {
    this.root.replaceChildren();
    create(this.root, 'h2', 'Controls');
    // A waiting slot shows its instructions unless there is something newer to say.
    const waiting = this.selected && this.message === SELECT_HINT ? this.selected : null;
    const status = create(
      this.root,
      'p',
      waiting
        ? `Press or click a key for ${actionNamed(waiting.action).label}. ` +
            'Esc cancels, Backspace empties the slot.'
        : this.message
    );
    status.className = 'controls-status';
    status.setAttribute('aria-live', 'polite');

    this.addKeyboard();

    const legend = create(this.root, 'div');
    legend.className = 'controls-legend';
    for (const [state, label] of LEGEND) {
      const entry = create(legend, 'span', label);
      entry.dataset.state = state;
    }
    for (const warning of overlapWarnings(this.bindings)) {
      create(this.root, 'p', warning).className = 'controls-warning';
    }

    const focusTarget = this.addSlots(focus);

    const footer = create(this.root, 'div');
    footer.className = 'controls-footer';
    button(footer, 'Reset to defaults', () => {
      const stored = this.bindings.reset();
      this.select(null);
      this.message = stored
        ? 'Default keys restored.'
        : 'Default keys restored, but not saved: storage is unavailable.';
      this.onChange();
      this.render();
    }).className = 'control-button';
    button(footer, 'Back (Esc)', () => this.onBack()).className = 'control-button';
    focusTarget?.focus();
  }

  private addKeyboard(): void {
    const keyboard = create(this.root, 'div');
    keyboard.className = 'keyboard';
    keyboard.style.setProperty('--columns', String(KEYBOARD_WIDTH));
    keyboard.style.setProperty('--rows', String(KEYBOARD_HEIGHT));
    const highlighted = this.selected ? this.bindings.keysFor(this.selected.action) : [];
    for (const cap of KEY_CAPS) this.addKey(keyboard, cap, highlighted.includes(cap.code));
  }

  private addKey(keyboard: HTMLElement, cap: KeyCap, highlighted: boolean): void {
    const key = button(keyboard, '', () => {
      if (this.selected) {
        this.choose(cap.code);
        return;
      }
      this.message = this.describe(cap.code);
      this.render();
    });
    key.className = 'key';
    key.dataset.state = keyState(this.bindings, cap.code);
    if (highlighted) key.dataset.selected = 'true';
    key.title = this.describe(cap.code);
    key.setAttribute('aria-label', key.title);
    for (const property of ['x', 'y', 'width', 'height'] as const) {
      key.style.setProperty(`--${property}`, String(cap[property]));
    }

    create(key, 'span', cap.label);
    const actions = this.bindings.actionsFor(cap.code);
    const names: string[] = actions.map((action) => actionNamed(action).short);
    const fixed = FIXED_KEYS.get(cap.code);
    if (fixed) names.push(fixed);
    for (const name of names.slice(0, NAMES_ON_KEY)) create(key, 'small', name);
    if (names.length > NAMES_ON_KEY) {
      key.lastElementChild!.textContent = `+${names.length - NAMES_ON_KEY + 1} more`;
    }
  }

  private addSlots(focus: Selection | null): HTMLButtonElement | null {
    const list = create(this.root, 'div');
    list.className = 'controls-bindings';
    let focusTarget: HTMLButtonElement | null = null;
    for (const { id, label } of GAME_ACTIONS) {
      const row = create(list, 'div');
      create(row, 'span', label);
      for (const slot of SLOTS) {
        const code = this.bindings.keyAt(id, slot);
        const waiting = this.selected?.action === id && this.selected.slot === slot;
        const text = waiting ? 'Press a key…' : code === null ? '—' : keyName(code);
        const control = button(row, text, () => {
          this.select(waiting ? null : { action: id, slot });
          this.message = SELECT_HINT;
          this.render({ action: id, slot });
        });
        control.className = 'control-button';
        control.setAttribute('aria-pressed', String(waiting));
        control.setAttribute('aria-label', `${label}, key ${slot + 1}: ${text}`);
        if (focus?.action === id && focus.slot === slot) focusTarget = control;
      }
    }
    return focusTarget;
  }
}
