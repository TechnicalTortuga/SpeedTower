import { describe, expect, it } from 'vitest';
import {
  GAME_ACTIONS,
  InvalidKeyError,
  isAssignable,
  KeyBindings,
  type BindingStore,
} from '../keybindings';

function memory(initial: string | null = null): BindingStore {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_, next) => {
      value = next;
    },
  };
}

describe('key bindings', () => {
  it('starts with assignable defaults that do not overlap', () => {
    const bindings = new KeyBindings();
    const keys = GAME_ACTIONS.flatMap(({ id }) => bindings.keysFor(id));
    expect(keys.every(isAssignable)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    expect(bindings.label('left')).toBe('A/←');
    expect(bindings.short('sprint')).toBe('Shift');
    expect(bindings.keysFor('slide')).toEqual(['KeyC','AltLeft']);
  });

  it('lets actions share a key but holds it once per action', () => {
    const bindings = new KeyBindings();
    bindings.assign('jump', 1, 'KeyW');
    expect(bindings.actionsFor('KeyW')).toEqual(['up', 'jump']);
    bindings.assign('jump', 0, 'KeyW');
    expect(bindings.keysFor('jump')).toEqual(['KeyW']);
    expect(bindings.keyAt('jump', 1)).toBeNull();
  });

  it('rejects keys that cannot be assigned', () => {
    const bindings = new KeyBindings();
    for (const code of ['Escape', 'F3', 'F5', 'Tab', 'ControlLeft', 'Backspace', 'CapsLock']) {
      expect(() => bindings.assign('jump', 0, code)).toThrow(InvalidKeyError);
    }
    expect(bindings.keysFor('jump')).toEqual(['Space']);
  });

  it('saves changes, emptied slots included, and restores the defaults', () => {
    const store = memory();
    const bindings = new KeyBindings(store);
    expect(bindings.assign('jump', 1, 'KeyJ')).toBe(true);
    bindings.clear('left', 0);
    const reloaded = new KeyBindings(store);
    expect(reloaded.keysFor('jump')).toEqual(['Space', 'KeyJ']);
    expect(reloaded.keysFor('left')).toEqual(['ArrowLeft']);
    reloaded.reset();
    expect(new KeyBindings(store).keysFor('left')).toEqual(['KeyA', 'ArrowLeft']);
  });

  it('replaces malformed saved bindings with defaults', () => {
    expect(new KeyBindings(memory('not json')).keysFor('jump')).toEqual(['Space']);
    const bindings = new KeyBindings(
      memory(
        '{"jump":["Escape",null],"up":["KeyI"],"down":["KeyK","KeyK"],"left":["KeyJ",null]}'
      )
    );
    expect(bindings.keysFor('jump')).toEqual(['Space']);
    expect(bindings.keysFor('up')).toEqual(['KeyW', 'ArrowUp']);
    expect(bindings.keysFor('down')).toEqual(['KeyS', 'ArrowDown']);
    expect(bindings.keysFor('left')).toEqual(['KeyJ']);
    expect(bindings.keysFor('slide')).toEqual(['KeyC','AltLeft']);
  });

  it('keeps working when the browser refuses storage', () => {
    const refuse = (): never => {
      throw new Error('blocked');
    };
    const bindings = new KeyBindings({ getItem: refuse, setItem: refuse });
    expect(bindings.assign('reset', 0, 'KeyT')).toBe(false);
    expect(bindings.keysFor('reset')).toEqual(['KeyT']);
  });
});
