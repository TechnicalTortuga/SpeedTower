import type { Direction, MoveInput } from './controller';

export interface TickInput extends MoveInput {
  useFirstSlot: boolean;
  useSecondSlot: boolean;
}

const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const UP_KEYS = ['KeyW', 'ArrowUp'];
const DOWN_KEYS = ['KeyS', 'ArrowDown'];
const SPRINT_KEYS = ['ShiftLeft', 'ShiftRight'];
/** Keys that still work while a menu control has focus. */
const GLOBAL_KEYS = new Set(['Escape', 'F3']);
const GAME_KEYS = new Set([
  ...LEFT_KEYS,
  ...RIGHT_KEYS,
  ...UP_KEYS,
  ...DOWN_KEYS,
  ...SPRINT_KEYS,
  'F3',
  'Space',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyL',
  'KeyG',
  'Escape',
]);

/** Keyboard state with press edges that last until a simulation step consumes them. */
export class KeyboardInput {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();

  /** Returns false for keys the game does not use. */
  press(code: string): boolean {
    if (!GAME_KEYS.has(code)) return false;
    if (!this.held.has(code)) this.pressed.add(code);
    this.held.add(code);
    return true;
  }

  release(code: string): void {
    this.held.delete(code);
  }

  clear(): void {
    this.held.clear();
    this.pressed.clear();
  }

  /** True once per physical press. */
  takePress(code: string): boolean {
    return this.pressed.delete(code);
  }

  takeTick(): TickInput {
    const axis = (positive: string[], negative: string[]): Direction => {
      const down = (keys: string[]): number => (keys.some((key) => this.held.has(key)) ? 1 : 0);
      return (down(positive) - down(negative)) as Direction;
    };
    const jumpPressed = this.takePress('Space');
    return {
      move: this.horizontalMove(),
      climb: axis(UP_KEYS, DOWN_KEYS),
      jumpPressed,
      // A tap shorter than one step still counts as held for the step that jumps.
      jumpHeld: jumpPressed || this.held.has('Space'),
      sprint: SPRINT_KEYS.some((key) => this.held.has(key)),
      useFirstSlot: this.takePress('KeyQ'),
      useSecondSlot: this.takePress('KeyE'),
    };
  }

  /**
   * The most recently pressed direction wins, so a player can pivot before letting go
   * of the other key. Releasing it returns to a direction that is still held.
   */
  private horizontalMove(): Direction {
    let move: Direction = 0;
    // Sets iterate in insertion order, so the latest press is applied last.
    for (const key of this.held) {
      // The camera looks inward, so increasing columns run toward the left of the screen.
      if (LEFT_KEYS.includes(key)) move = 1;
      else if (RIGHT_KEYS.includes(key)) move = -1;
    }
    return move;
  }

  /** Listens to the window and returns a function that detaches the listeners. */
  attach(target: Window): () => void {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const inMenu =
        event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement;
      if (inMenu && !GLOBAL_KEYS.has(event.code)) return;
      if (event.repeat) {
        if (GAME_KEYS.has(event.code)) event.preventDefault();
        return;
      }
      if (this.press(event.code)) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent): void => this.release(event.code);

    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    return () => {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
    };
  }
}
