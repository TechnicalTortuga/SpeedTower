import { InvalidSeedError, parseSeed } from '../run/seeds';
import type { BestTimes, FastestTime } from '../run/storage';
import { formatBest, formatTime } from './hud';

export interface PauseActions {
  resume(): void;
  resetLevel(): void;
  restartRun(): void;
  newSeed(): void;
  playSeed(seed: number): void;
  saveSeed(seed: number): void;
  removeSeed(seed: number): void;
}

export interface PauseModel {
  seed: number;
  startSeed: number;
  previousSeed: number | null;
  /** False when there is no level to return to, such as after a loading failure. */
  canResume: boolean;
  message: string;
  saved: readonly { seed: number; best: BestTimes }[];
  /** Fastest clean level times of any seed, quickest first. */
  fastest: readonly FastestTime[];
}

function create<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  text = ''
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.appendChild(node);
  return node;
}

function button(parent: HTMLElement, label: string, onClick: () => void): HTMLButtonElement {
  const node = create(parent, 'button', label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export class PauseMenu {
  private readonly overlay: HTMLDivElement;

  constructor(
    parent: HTMLElement,
    private readonly actions: PauseActions
  ) {
    this.overlay = create(parent, 'div');
    this.overlay.className = 'pause-menu';
    this.overlay.hidden = true;
  }

  show(model: PauseModel): void {
    this.overlay.replaceChildren();
    this.overlay.hidden = false;
    const panel = create(this.overlay, 'div');
    panel.className = 'pause-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Pause menu');
    create(panel, 'h2', 'Paused');
    create(panel, 'p', model.message).className = 'pause-message';

    const main = create(panel, 'div');
    main.className = 'pause-buttons';
    const resume = button(main, 'Resume (Esc)', () => this.actions.resume());
    const reset = button(main, 'Reset level (R)', () => this.actions.resetLevel());
    resume.disabled = !model.canResume;
    reset.disabled = !model.canResume;
    button(main, `Restart run (seed ${model.startSeed})`, () => this.actions.restartRun());
    button(main, 'New random seed', () => this.actions.newSeed());

    const save = create(panel, 'div');
    save.className = 'pause-buttons';
    button(save, `Save current seed (${model.seed})`, () => this.actions.saveSeed(model.seed));
    const previous = model.previousSeed;
    const savePrevious = button(
      save,
      previous === null ? 'No previous seed yet' : `Save previous seed (${previous})`,
      () => {
        if (previous !== null) this.actions.saveSeed(previous);
      }
    );
    savePrevious.disabled = previous === null;

    this.addSeedForm(panel);
    this.addFastestList(panel, model.fastest);
    this.addSavedList(panel, model.saved);
    if (model.canResume) resume.focus();
  }

  hide(): void {
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
  }

  dispose(): void {
    this.overlay.remove();
  }

  private addSeedForm(panel: HTMLElement): void {
    const form = create(panel, 'form');
    const input = create(form, 'input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.maxLength = 10;
    input.placeholder = 'Seed number';
    input.setAttribute('aria-label', 'Seed number');
    create(form, 'button', 'Play seed').type = 'submit';
    const error = create(panel, 'p');
    error.className = 'pause-error';

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      try {
        this.actions.playSeed(parseSeed(input.value));
      } catch (failure) {
        if (!(failure instanceof InvalidSeedError)) throw failure;
        error.textContent = failure.message;
      }
    });
  }

  private addFastestList(panel: HTMLElement, fastest: PauseModel['fastest']): void {
    create(panel, 'h3', 'Fastest levels');
    if (fastest.length === 0) {
      create(panel, 'p', 'Finish a level without pausing to set a time.');
      return;
    }
    const list = create(panel, 'ol');
    for (const { seed, milliseconds } of fastest) {
      const item = create(list, 'li');
      create(item, 'span', `${formatTime(milliseconds)} — seed ${seed}`);
      button(item, 'Play', () => this.actions.playSeed(seed));
    }
  }

  private addSavedList(panel: HTMLElement, saved: PauseModel['saved']): void {
    create(panel, 'h3', 'Saved seeds');
    if (saved.length === 0) {
      create(panel, 'p', 'None saved yet.');
      return;
    }
    const list = create(panel, 'ul');
    for (const { seed, best } of saved) {
      const item = create(list, 'li');
      create(item, 'span', `${seed} — ${formatBest(best)}`);
      button(item, 'Play', () => this.actions.playSeed(seed));
      button(item, 'Remove', () => this.actions.removeSeed(seed));
    }
  }
}
