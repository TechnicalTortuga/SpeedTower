import { neonBeatPulse } from './neon_beat';

/** Independent music and outcome channels; no rendering or simulation dependencies. */
export type MusicTrack = 'menu' | 'tower' | 'neon';
export type Fanfare = 'record' | 'success' | 'failure';

const MUSIC: Record<MusicTrack, string> = {
  menu: 'audio/music/MainMenu.mp3',
  tower: 'audio/music/TowerTheme.mp3',
  neon: 'audio/music/NeonHorizon.mp3',
};
const FANFARE: Record<Fanfare, string> = {
  record: 'audio/fanfare/NewRecord.mp3',
  success: 'audio/fanfare/Success.mp3',
  failure: 'audio/fanfare/Failure.mp3',
};

export class Soundtrack {
  private readonly background: HTMLAudioElement | null;
  private readonly sting: HTMLAudioElement | null;
  private track: MusicTrack | null = null;
  private active = false;
  private generation = 0;
  private musicVolume = 0.45;
  private fanfareVolume = 0.45;
  private muted = false;

  constructor(makeAudio: (() => HTMLAudioElement) | null =
    typeof Audio === 'undefined' ? null : () => new Audio()) {
    this.background = makeAudio?.() ?? null;
    this.sting = makeAudio?.() ?? null;
    if (this.background) {
      this.background.loop = true;
      this.background.preload = 'auto';
    }
    if (this.sting) {
      this.sting.loop = false;
      this.sting.preload = 'auto';
      this.sting.addEventListener('ended', this.onEnded);
      this.sting.addEventListener('error', this.onError);
    }
  }

  setVolume(music: number, fanfare: number, muted: boolean): void {
    this.musicVolume = music;
    this.fanfareVolume = fanfare;
    this.muted = muted;
    this.mix();
    if (this.active && fanfare === 0) this.stopFanfare();
  }

  music(track: MusicTrack): void {
    if (!this.background) return;
    if (this.track !== track) {
      this.track = track;
      this.background.pause();
      this.background.src = import.meta.env.BASE_URL + MUSIC[track];
      this.mix();
    }
    this.unlock();
  }

  /** The shader uses the actual audible soundtrack position, including loop/retry/resume. */
  get neonPulse():number {
    const media=this.background;
    if(this.track!=='neon' || this.active || this.muted || this.musicVolume===0 ||
       !media || media.paused || media.seeking || media.readyState<2)return 0;
    return neonBeatPulse(media.currentTime);
  }

  /** Never start the soundtrack while a fanfare owns playback. */
  unlock(): void {
    if (!this.active && this.background && this.track && this.background.paused) {
      void this.background.play().catch(() => { /* retry on next user gesture */ });
    }
  }

  fanfare(kind: Fanfare): void {
    if (!this.sting || this.fanfareVolume === 0) return;
    const generation = ++this.generation;
    this.sting.pause();
    this.sting.src = import.meta.env.BASE_URL + FANFARE[kind];
    this.active = true;
    // Pause, not mute or duck, so the music resumes at the exact same position.
    this.background?.pause();
    this.mix();
    void this.sting.play().catch(() => {
      if (generation === this.generation) this.stopFanfare();
    });
  }

  stopFanfare(): void {
    ++this.generation;
    this.sting?.pause();
    this.active = false;
    this.unlock();
  }

  private onEnded = (): void => {
    if (this.sting?.ended) this.stopFanfare();
  };

  private onError = (): void => {
    if (this.sting?.error) this.stopFanfare();
  };

  private mix(): void {
    if (this.background) {
      this.background.volume = this.musicVolume;
      this.background.muted = this.muted;
    }
    if (this.sting) {
      this.sting.volume = this.fanfareVolume;
      this.sting.muted = this.muted;
    }
  }

  dispose(): void {
    this.track = null;
    this.stopFanfare();
    this.sting?.removeEventListener('ended', this.onEnded);
    this.sting?.removeEventListener('error', this.onError);
    for (const media of [this.background, this.sting]) {
      if (!media) continue;
      media.pause();
      media.removeAttribute('src');
      media.load();
    }
  }
}
