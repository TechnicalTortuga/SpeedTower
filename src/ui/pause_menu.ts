import { InvalidSeedError, parseSeed } from '../run/seeds';
import type { BestTimes, FastestTime } from '../run/storage';
import { formatBest, formatTime } from './hud';

export interface PauseActions {
  resume(): void;
  resetLevel(): void;
  restartRun(): void;
  newSeed(): void;
  playSeed(seed: number): void;
  toggleLoop(): void;
  toggleGhost(): void;
  saveSeed(seed: number): void;
  removeSeed(seed: number): void;
}

export interface PauseModel {
  seed: number;
  startSeed: number;
  previousSeed: number | null;
  /** False when there is no level to return to, such as after a loading failure. */
  canResume: boolean;
  looping: boolean;
  ghost: boolean;
  message: string;
  saved: readonly { seed: number; best: BestTimes }[];
  /** Fastest clean level times of any seed, quickest first. */
  fastest: readonly FastestTime[];
}

/** The "How to play" panel. Update it when movement, boosts or timing rules change. */
const GUIDE: readonly { title: string; tips: readonly [string, string][] }[] = [
  {
    title: 'Moving',
    tips: [
      [
        'Run',
        'A and D, or the arrow keys. Your latest press wins, so you can turn before letting go of the other key.',
      ],
      ['Sprint', 'Hold Shift to go about a third faster.'],
      ['Jump', 'Hold Space to go high (about 3 blocks), or tap it for a small hop.'],
      ['Air control', 'You can steer and turn instantly in mid-air.'],
      [
        'Forgiving jumps',
        'Pressing a moment before you land, or just after you run off a ledge, still works.',
      ],
    ],
  },
  {
    title: 'Advanced moves',
    tips: [
      [
        'Wall jump',
        'In the air next to a wall, press Space to kick off it. Keep holding toward the wall and press again to climb it.',
      ],
      ['Wall slide', 'Hold toward a wall while falling to slide down it slowly.'],
      [
        'Fast fall',
        'Press S in the air to dive. If you were already holding S when you jumped, tap it again.',
      ],
      [
        'Bunny hop',
        'While running, press Space right as you land. Each well-timed hop adds a little speed, up to five in a row. Turning, stopping, hitting a wall or being late ends the chain. Mashing Space does not work.',
      ],
      [
        'Ladders',
        'W climbs up and S climbs down, faster than you can run. Jump off whenever you like.',
      ],
      ['Thin red platforms', 'Jump up through them. Press S to drop down through them.'],
    ],
  },
  {
    title: 'In the tower',
    tips: [
      ['Portals', 'Start at the blue ring. Reach the bright cyan ring to finish the level.'],
      ['Green pads', 'Step on one to be launched very high.'],
      ['Orange platforms', 'They crumble soon after you stand on them.'],
      ['Spikes', 'Touching one resets the level. Falling never hurts.'],
      [
        'Gold chests',
        'Touch one to get a speed boost, a jump boost or a shield. A chest stays shut if you have no room for its item.',
      ],
      [
        'Boosts',
        'Press Q or E to use one. It lasts 5 seconds. Sprint adds nothing during a speed boost.',
      ],
      [
        'Shield',
        'Works by itself. It saves you from one spike hit, then keeps you safe for 3 seconds.',
      ],
    ],
  },
  {
    title: 'Speedrunning',
    tips: [
      [
        'The clock',
        'It waits until you move. This applies at the start, after a reset and on every new level.',
      ],
      [
        'Level and run time',
        'The big timer is this level. "Run" adds up all your time, including failed attempts.',
      ],
      [
        'Reset fast',
        'Press R to try the level again. Chests, boosts and crumbled platforms come back.',
      ],
      ['Practice one tower', 'Press L to loop: finishing puts you back at the start of the same seed.'],
      [
        'Ghost',
        'The see-through runner is your best unpaused run on this seed. The number under the timer shows how far ahead (green, −) or behind (red, +) you are each time you get higher. Press G to hide or show it.',
      ],
      [
        'Height bar',
        'The bar on the right fills as you climb toward the exit. The white line is your ghost.',
      ],
      [
        'Seeds',
        'A seed number always builds the same tower with the same chest contents. Save the ones you like.',
      ],
      [
        'Best times',
        'Kept for each seed and overall. Pausing, including opening this menu mid-level, files that attempt as "paused", which does not count overall.',
      ],
      ['Other keys', 'Esc pauses. F3 shows or hides the performance stats.'],
    ],
  },
];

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
    const previous = model.previousSeed;
    const playPrevious = button(
      main,
      previous === null ? 'No previous seed yet' : `Play previous seed (${previous})`,
      () => {
        if (previous !== null) this.actions.playSeed(previous);
      }
    );
    playPrevious.disabled = previous === null;

    const seedOptions = create(panel, 'div');
    seedOptions.className = 'pause-buttons';
    const loop = button(
      seedOptions,
      `Loop current seed: ${model.looping ? 'On' : 'Off'} (L)`,
      () => this.actions.toggleLoop()
    );
    loop.setAttribute('aria-pressed', String(model.looping));
    const ghost = button(
      seedOptions,
      `Ghost of your best run: ${model.ghost ? 'On' : 'Off'} (G)`,
      () => this.actions.toggleGhost()
    );
    ghost.setAttribute('aria-pressed', String(model.ghost));
    button(seedOptions, `Save current seed (${model.seed})`, () =>
      this.actions.saveSeed(model.seed)
    );

    this.addSeedForm(panel);
    this.addFastestList(panel, model.fastest);
    this.addSavedList(panel, model.saved);
    this.addGuide();
    if (model.canResume) resume.focus();
  }

  hide(): void {
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
  }

  dispose(): void {
    this.overlay.remove();
  }

  private addGuide(): void {
    const guide = create(this.overlay, 'aside');
    guide.className = 'pause-guide';
    guide.setAttribute('aria-label', 'How to play');
    create(guide, 'h2', 'How to play');
    for (const { title, tips } of GUIDE) {
      create(guide, 'h3', title);
      const list = create(guide, 'dl');
      for (const [name, explanation] of tips) {
        create(list, 'dt', name);
        create(list, 'dd', explanation);
      }
    }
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
