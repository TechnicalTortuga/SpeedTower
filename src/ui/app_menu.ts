import { CAMPAIGN_SEEDS, type RunSpec } from '../run/modes';
import { parseSeed, randomSeed } from '../run/seeds';
import type { GameAudio } from '../run/audio';
import { button, create } from './dom';
import { formatTime } from './hud';

export class AppMenu {
  private readonly root: HTMLElement;
  constructor(parent: HTMLElement, private readonly audio: GameAudio, private readonly start: (spec: RunSpec) => void) {
    this.root = create(parent, 'section');
    this.root.className = 'app-menu';
    this.home();
  }
  private panel(title: string, subtitle: string): HTMLElement {
    this.root.hidden = false;
    this.root.replaceChildren();
    const panel = create(this.root, 'div');
    panel.className = 'app-panel';
    create(panel, 'p', 'GROUP 07  /  ASCENT').className = 'app-kicker';
    create(panel, 'h1', title);
    create(panel, 'p', subtitle).className = 'app-subtitle';
    return panel;
  }
  private action(parent: HTMLElement, label: string, action: () => void): void {
    button(parent, label, () => { this.audio.cue('click'); action(); });
  }
  home(): void {
    const panel = this.panel('SPEEDTOWER', 'Climb the keep. Race the sky.');
    this.action(panel, 'PLAY  ›', () => this.play());
    this.action(panel, 'OPTIONS', () => this.options());
    create(panel, 'small', 'A procedural tower climbing game');
  }
  private play(): void {
    const panel = this.panel('PLAY', 'Choose how far the climb takes you.');
    this.action(panel, 'SEEDED TOWERS  ›', () => this.seeds());
    create(panel, 'p', 'Race a fixed tower from start to summit.');
    this.action(panel, 'ENDLESS ASCENT  ›', () => this.start({ mode: 'endless', seed: randomSeed() }));
    create(panel, 'p', 'Each summit opens the next deterministic tower. No final stage.');
    this.action(panel, '‹ BACK', () => this.home());
  }
  private seeds(): void {
    const panel = this.panel('SELECT TOWER', 'Each seed has a summit and a best time.');
    for (const level of CAMPAIGN_SEEDS) {
      this.action(panel, level.name + '  /  ' + level.seed, () => this.start({ mode: 'finite', seed: level.seed }));
    }
    const form = create(panel, 'form');
    const input = create(form, 'input');
    input.placeholder = 'Custom seed'; input.inputMode = 'numeric';
    input.setAttribute('aria-label', 'Custom seed');
    create(form, 'button', 'PLAY SEED').type = 'submit';
    const error = create(panel, 'p');
    error.setAttribute('role', 'alert');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      try { this.start({ mode: 'finite', seed: parseSeed(input.value) }); }
      catch (failure) { error.textContent = String((failure as Error).message); }
    });
    this.action(panel, '‹ BACK', () => this.play());
  }
  private options(): void {
    const panel = this.panel('OPTIONS', 'Audio settings are saved on this device.');
    const volume = create(panel, 'label', 'MASTER VOLUME');
    const slider = create(volume, 'input');
    slider.type = 'range'; slider.min = '0'; slider.max = '100';
    slider.value = String(Math.round(this.audio.options.volume * 100));
    slider.setAttribute('aria-label', 'Master volume');
    const readout = create(volume, 'span', slider.value + '%');
    slider.addEventListener('input', () => {
      readout.textContent = slider.value + '%';
      this.audio.set({ ...this.audio.options, volume: Number(slider.value) / 100 });
    });
    slider.addEventListener('change', () => this.audio.cue('click'));
    const mute = create(panel, 'label', 'MUTE AUDIO ');
    const checkbox = create(mute, 'input'); checkbox.type = 'checkbox'; checkbox.checked = this.audio.options.muted;
    checkbox.addEventListener('change', () => this.audio.set({ ...this.audio.options, muted: checkbox.checked }));
    this.action(panel, 'TEST SOUND', () => this.audio.cue('boost'));
    this.action(panel, '‹ BACK', () => this.home());
  }
  results(spec: RunSpec, milliseconds: number, actualSeed: number): void {
    const panel = this.panel('SUMMIT REACHED', 'Tower ' + actualSeed + '  /  ' + formatTime(milliseconds));
    this.action(panel, 'RETRY TOWER', () => this.start({ ...spec, seed: actualSeed }));
    this.action(panel, 'SELECT TOWER', () => this.seeds());
    this.action(panel, 'MAIN MENU', () => this.home());
  }
  hide(): void { this.root.hidden = true; }
  dispose(): void { this.root.remove(); }
}
