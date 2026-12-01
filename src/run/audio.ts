import { Soundtrack, type Fanfare, type MusicTrack } from './soundtrack';

export interface AudioOptions { music: number; fanfare: number; effects: number; muted: boolean }
const DEFAULT_VOLUME = 0.45;
const volume = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
const KEY = 'speedtower.audio.v1';
export class GameAudio {
  private context: AudioContext | null = null;
  private readonly soundtrack = new Soundtrack();
  options: AudioOptions = { music: DEFAULT_VOLUME, fanfare: DEFAULT_VOLUME, effects: DEFAULT_VOLUME, muted: false };
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? 'null') as (Partial<AudioOptions> & { volume?: number }) | null;
      if (saved && typeof saved === 'object') {
        const legacy = volume(saved.volume, DEFAULT_VOLUME);
        this.options = { music: volume(saved.music, legacy), fanfare: volume(saved.fanfare, legacy),
          effects: volume(saved.effects, legacy), muted: saved.muted === true };
      }
    } catch { /* private browsing and invalid data keep defaults */ }
    this.soundtrack.setVolume(this.options.music, this.options.fanfare, this.options.muted);
  }
  set(options: AudioOptions): void {
    this.options = { music: volume(options.music, this.options.music),
      fanfare: volume(options.fanfare, this.options.fanfare),
      effects: volume(options.effects, this.options.effects), muted: options.muted };
    this.soundtrack.setVolume(this.options.music, this.options.fanfare, this.options.muted);
    try { this.storage?.setItem(KEY, JSON.stringify(this.options)); } catch { /* optional persistence */ }
  }
  get neonPulse():number { return this.soundtrack.neonPulse; }
  music(track: MusicTrack): void { this.soundtrack.music(track); }
  fanfare(kind: Fanfare): void { this.soundtrack.fanfare(kind); }
  stopFanfare(): void { this.soundtrack.stopFanfare(); }
  unlock(): void { this.soundtrack.unlock(); }

  cue(kind: 'click' | 'jump' | 'land' | 'boost'): void {
    if (this.options.muted || this.options.effects === 0 || typeof AudioContext === 'undefined') return;
    try {
      const context = this.context ??= new AudioContext();
      if (context.state === 'suspended') void context.resume().catch(() => {});
      if (context.state !== 'running') return;
      const tone = context.createOscillator(), gain = context.createGain();
      const now = context.currentTime;
      const tones = { click: 320, jump: 430, land: 100, boost: 660 };
      const length = 0.075;
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(tones[kind], now);
      tone.frequency.exponentialRampToValueAtTime(tones[kind] * 0.65, now + length);
      gain.gain.setValueAtTime(Math.max(0.001, this.options.effects * 0.09), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + length);
      tone.connect(gain).connect(context.destination);
      tone.start(); tone.stop(now + length);
      tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    } catch { /* audio is optional */ }
  }
  dispose(): void { this.soundtrack.dispose(); if (this.context) void this.context.close().catch(() => {}); }
}
