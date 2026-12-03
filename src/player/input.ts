import type { Direction, MoveInput } from './controller';
import { FIXED_KEYS, KeyBindings, type Action } from './keybindings';

export interface TickInput extends MoveInput {
  useFirstSlot: boolean;
  useSecondSlot: boolean;
}

/** Takes over key presses. Returns false to leave a key to the browser. */
export type KeyInterceptor = (code: string) => boolean;

/** Keyboard state with press edges that last until a simulation step consumes them. */
export class KeyboardInput {
  private readonly held = new Set<string>();
  /** Fixed keys pressed and not yet consumed. */
  private readonly pressedKeys = new Set<string>();
  /** Actions pressed and not yet consumed; kept per action so shared keys reach each. */
  private readonly pressedActions = new Set<Action>();
  private interceptor: KeyInterceptor | null = null;

  constructor(private readonly bindings: KeyBindings = new KeyBindings()) {}

  /** Returns false for keys the game does not use. */
  press(code: string): boolean {
    const actions = this.bindings.actionsFor(code);
    const fixed = FIXED_KEYS.has(code);
    if (actions.length === 0 && !fixed) return false;
    if (!this.held.has(code)) {
      if (fixed) this.pressedKeys.add(code);
      for (const action of actions) this.pressedActions.add(action);
    }
    this.held.add(code);
    return true;
  }

  release(code: string): void {
    this.held.delete(code);
  }

  clear(): void {
    this.held.clear();
    this.pressedKeys.clear();
    this.pressedActions.clear();
  }

  /** Sends key presses to `interceptor` instead of the game; null restores the game. */
  intercept(interceptor: KeyInterceptor | null): void {
    this.interceptor = interceptor;
  }

  /** True once per physical press of a fixed key. */
  takePress(code: string): boolean {
    return this.pressedKeys.delete(code);
  }

  /** True once per physical press of any key bound to the action. */
  takeAction(action: Action): boolean {
    return this.pressedActions.delete(action);
  }

  takeTick(): TickInput {
    const down = (action: Action): number => (this.isHeld(action) ? 1 : 0);
    const jumpPressed = this.takeAction('jump');
    return {
      move: this.horizontalMove(),
      climb: (down('up') - down('down')) as Direction,
      jumpPressed,
      // A tap shorter than one step still counts as held for the step that jumps.
      jumpHeld: jumpPressed || this.isHeld('jump'),
      sprint: this.isHeld('sprint'),
      slidePressed: this.takeAction('slide'),
      useFirstSlot: this.takeAction('boost1'),
      useSecondSlot: this.takeAction('boost2'),
    };
  }

  private isHeld(action: Action): boolean {
    return this.bindings.keysFor(action).some((key) => this.held.has(key));
  }

  /**
   * The most recently pressed direction wins, so a player can pivot before letting go
   * of the other key. Releasing it returns to a direction that is still held.
   */
  private horizontalMove(): Direction {
    let move: Direction = 0;
    // Sets iterate in insertion order, so the latest press is applied last.
    for (const key of this.held) {
      const actions = this.bindings.actionsFor(key);
      // The camera looks inward, so increasing columns run toward the left of the screen.
      if (actions.includes('left')) move = 1;
      if (actions.includes('right')) move = -1;
    }
    return move;
  }

  /** Listens to the window and returns a function that detaches the listeners. */
  attach(target: Window): () => void {
    /** An intercepted key still held; its release must not click a focused button. */
    let intercepted: string | null = null;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey) return;
      // A bound Alt/Option key can slide and accompany movement; unrelated Alt shortcuts stay with the browser.
      if (event.altKey && event.code !== 'AltLeft' && event.code !== 'AltRight' &&
          !this.held.has('AltLeft') && !this.held.has('AltRight')) return;
      if (this.interceptor) {
        const taken = !event.repeat && this.interceptor(event.code);
        if (taken) intercepted = event.code;
        if (taken || event.repeat) event.preventDefault();
        return;
      }
      const inMenu =
        event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement;
      // Only the fixed keys still work while a menu control has focus.
      if (inMenu && !FIXED_KEYS.has(event.code)) return;
      if (event.repeat) {
        if (FIXED_KEYS.has(event.code) || this.bindings.actionsFor(event.code).length > 0) {
          event.preventDefault();
        }
        return;
      }
      if (this.press(event.code)) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === intercepted) {
        event.preventDefault();
        intercepted = null;
      }
      this.release(event.code);
    };

    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    return () => {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
    };
  }
}
