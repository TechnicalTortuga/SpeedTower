import { describe, expect, it } from 'vitest';
import { GameAudio } from '../audio';

function storage(initial: string): Pick<Storage, 'getItem' | 'setItem'> {
  let saved = initial;
  return { getItem: () => saved, setItem: (_key:string, value:string) => { saved = value; } };
}
describe('independent audio settings', () => {
  it('migrates the previous master volume to each channel', () => {
    const audio = new GameAudio(storage(JSON.stringify({ volume:0.64, muted:true })));
    expect(audio.options).toEqual({ music:.64, fanfare:.64, effects:.64, muted:true });
    audio.dispose();
  });
  it('persists channel-specific values, clamps invalid numbers, and preserves the other channels', () => {
    const store = storage('{}');
    const audio = new GameAudio(store);
    audio.set({ music: .18, fanfare: .72, effects: 1.5, muted:false });
    const reloaded = new GameAudio(store);
    expect(reloaded.options).toEqual({ music:.18, fanfare:.72, effects:1, muted:false });
    reloaded.set({...reloaded.options, effects:-.5});
    expect(reloaded.options.effects).toBe(0);
    expect(reloaded.options.music).toBe(.18);
    reloaded.dispose(); audio.dispose();
  });
});
