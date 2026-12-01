import { describe, expect, it, vi } from 'vitest';
import { Soundtrack } from '../soundtrack';

class FakeAudio extends EventTarget {
  src = '';
  paused = true;
  currentTime = 0;
  readyState = 4;
  seeking = false;
  loop = false;
  preload = '';
  volume = 1;
  muted = false;
  ended = false;
  error: MediaError | null = null;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn(() => { this.src = ''; });
  load = vi.fn();
}
function fixture() {
  const music = new FakeAudio(), fanfare = new FakeAudio();
  const elements = [music, fanfare];
  const audio = new Soundtrack(() => elements.shift()! as unknown as HTMLAudioElement);
  return { music, fanfare, audio };
}

describe('music and fanfares', () => {
  it('loops the right soundtrack without restarting when it is selected again', () => {
    const { music, audio } = fixture();
    audio.music('menu');
    expect(music.src).toContain('audio/music/MainMenu.mp3');
    expect(music.loop).toBe(true);
    audio.music('menu');
    expect(music.play).toHaveBeenCalledTimes(1);
    audio.music('tower');
    expect(music.src).toContain('audio/music/TowerTheme.mp3');
    expect(music.play).toHaveBeenCalledTimes(2);
    audio.dispose();
    expect(music.paused).toBe(true);
    expect(music.src).toBe('');
  });

  it('plays one-shot outcomes, pauses music and resumes it on completion', () => {
    const { music, fanfare, audio } = fixture();
    audio.setVolume(0.8, 0.37, false);
    audio.music('tower');
    for (const [kind, name] of [['record', 'NewRecord'], ['success', 'Success'], ['failure', 'Failure']] as const) {
      fanfare.ended = false;
      audio.fanfare(kind);
      expect(fanfare.src).toContain('audio/fanfare/' + name + '.mp3');
      expect(fanfare.loop).toBe(false);
      expect(music.paused).toBe(true);
      expect(music.volume).toBe(0.8);
      audio.unlock();
      expect(music.paused).toBe(true);
      expect(fanfare.volume).toBe(0.37);
      fanfare.ended = true;
      fanfare.dispatchEvent(new Event('ended'));
      expect(music.paused).toBe(false);
      expect(music.volume).toBe(0.8);
    }
    expect(music.play).toHaveBeenCalledTimes(4);
  });

  it('retains the fanfare when transitioning to results and stops it on retry', () => {
    const { music, fanfare, audio } = fixture();
    audio.music('tower');
    audio.fanfare('record');
    audio.music('menu');
    expect(fanfare.paused).toBe(false);
    expect(music.paused).toBe(true);
    audio.stopFanfare();
    audio.music('tower');
    expect(fanfare.paused).toBe(true);
    expect(music.paused).toBe(false);
    expect(music.volume).toBe(0.45);
    audio.setVolume(0.25, 0.65, true);
    expect(music.muted).toBe(true);
    expect(fanfare.muted).toBe(true);
    expect(music.volume).toBe(0.25);
    expect(fanfare.volume).toBe(0.65);
  });

  it('recovers from blocked autoplay and failed fanfare playback', async () => {
    const { music, fanfare, audio } = fixture();
    music.play.mockRejectedValueOnce(new Error('autoplay'));
    audio.music('menu');
    await Promise.resolve();
    expect(music.paused).toBe(true);
    audio.unlock();
    expect(music.paused).toBe(false);
    fanfare.play.mockRejectedValueOnce(new Error('media failed'));
    audio.fanfare('failure');
    await Promise.resolve();
    expect(music.paused).toBe(false);
    expect(music.volume).toBe(0.45);
  });
  it('selects the Neon Horizon track and gates its pulse on actual media playback', () => {
    const { music, fanfare, audio } = fixture();
    audio.music('neon');
    expect(music.src).toContain('audio/music/NeonHorizon.mp3');
    expect(music.loop).toBe(true);
    music.currentTime=13.3733333333;
    expect(audio.neonPulse).toBeGreaterThan(.85);
    audio.fanfare('failure');
    expect(music.paused).toBe(true);
    expect(audio.neonPulse).toBe(0);
    fanfare.ended=true;
    fanfare.dispatchEvent(new Event('ended'));
    expect(music.paused).toBe(false);
    expect(audio.neonPulse).toBeGreaterThan(.85);
    music.seeking=true;
    expect(audio.neonPulse).toBe(0);
    music.seeking=false;
    audio.setVolume(0,.5,false);
    expect(audio.neonPulse).toBe(0);
    audio.setVolume(.45,.5,true);
    expect(audio.neonPulse).toBe(0);
    audio.setVolume(.45,.5,false);
    audio.music('tower');
    expect(audio.neonPulse).toBe(0);
  });
  it('does not interrupt music when fanfares are turned off', () => {
    const { music, fanfare, audio } = fixture();
    audio.music('tower');
    audio.setVolume(0.8, 0, false);
    audio.fanfare('failure');
    expect(music.paused).toBe(false);
    expect(fanfare.paused).toBe(true);
    audio.setVolume(0.8, 0.4, false);
    audio.fanfare('record');
    expect(music.paused).toBe(true);
    audio.setVolume(0.8, 0, false);
    expect(music.paused).toBe(false);
    expect(fanfare.paused).toBe(true);
  });
  it('only plays the latest fanfare and stays paused until it finishes', async () => {
    const { music, fanfare, audio } = fixture();
    audio.music('tower');
    audio.fanfare('success');
    audio.fanfare('failure');
    expect(fanfare.src).toContain('Failure.mp3');
    expect(music.paused).toBe(true);
    fanfare.ended = true;
    fanfare.dispatchEvent(new Event('ended'));
    expect(music.paused).toBe(false);
    expect(fanfare.paused).toBe(true);
  });
});
