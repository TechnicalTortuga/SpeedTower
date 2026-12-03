import type { Action, KeyBindings } from '../player/keybindings';
import { InvalidSeedError, parseSeed } from '../run/seeds';
import type { BestTimes, FastestTime } from '../run/storage';
import type { ControlsPanel } from './controls_panel';
import { button, create } from './dom';
import { formatBest, formatTime } from './hud';
import { formatHeight } from './format_height';

export interface PauseActions {
  resume(): void;
  exit?(): void;
  resetLevel(): void;
  restartRun(): void;
  newSeed(): void;
  playSeed(seed: number): void;
  toggleLoop(): void;
  toggleAutoAdvance(): void;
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
  endless?:boolean;
  heightScore?:number;
  topScore?:number;
  looping: boolean;
  autoAdvance: boolean;
  ghost: boolean;
  message: string;
  saved: readonly { seed: number; best: BestTimes }[];
  /** Fastest clean level times of any seed, quickest first. */
  fastest: readonly FastestTime[];
}

interface GuideSection {
  title: string;
  tips: readonly [string, string][];
}

/**
 * The "How to play" panel, naming the player's own keys. Update it when movement,
 * boosts or timing rules change.
 */
const guideSections = (key: (action: Action) => string): readonly GuideSection[] => [
  {
    title: 'Moving',
    tips: [
      [
        'Run',
        `Left: ${key('left')}. Right: ${key('right')}. Your latest press wins, so you can turn before letting go of the other key.`,
      ],
      ['Sprint', `Hold ${key('sprint')} to go about a third faster.`],
      ['Slide', `While moving on the ground, tap ${key('slide')}. The slide carries you forward briefly even after releasing movement. Jump to cancel it.`],
      ['Zoom', `${key('zoomOut')} zooms out and ${key('zoomIn')} zooms in through three player-centered views.`],
      [
        'Jump',
        `Hold ${key('jump')} to go high (about 3.5 blocks), or tap it for a small hop.`,
      ],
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
        `In the air next to a wall, press ${key('jump')} to kick off it. Keep holding toward the wall and press again to climb it.`,
      ],
      ['Wall slide', 'Hold toward a wall while falling to slide down it slowly.'],
      [
        'Fast fall',
        `Press ${key('down')} in the air to dive. If you were already holding it when you jumped, tap it again.`,
      ],
      [
        'Bunny hop',
        `While running, press ${key('jump')} right as you land. Each well-timed hop adds a little speed, up to five in a row. Turning, stopping, hitting a wall or being late ends the chain. Mashing does not work.`,
      ],
      [
        'Ladders',
        `${key('up')} climbs up and ${key('down')} climbs down, faster than you can run. Jump off whenever you like.`,
      ],
      [
        'Thin red platforms',
        `Jump up through them. Press ${key('down')} to drop down through them.`,
      ],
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
        `Press ${key('boost1')} or ${key('boost2')} to use one. It lasts 5 seconds. Sprint adds nothing during a speed boost.`,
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
        'A new run counts down 3, 2, 1, GO! The clock starts on GO. After resetting a level or entering the next tower, its clock waits for your first movement.',
      ],
      [
        'Level and run time',
        'The big timer is this level. "Run" adds up all your time, including failed attempts.',
      ],
      [
        'Reset fast',
        `Press ${key('reset')} to try the level again. Chests, boosts and crumbled platforms come back.`,
      ],
      [
        'Practice one tower',
        `Press ${key('loop')} to loop: finishing puts you back at the start of the same seed.`,
      ],
      [
        'Ghost',
        `The see-through runner is your best unpaused run on this seed. The number under the timer shows how far ahead (green, −) or behind (red, +) you are each time you get higher. Press ${key('ghost')} to hide or show it.`,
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
      [
        'Other keys',
        'Esc pauses. F3 shows or hides the performance stats. The Controls button changes the rest.',
      ],
    ],
  },
];

export class PauseMenu {
  private readonly overlay: HTMLDivElement;
  private view: 'main' | 'controls' = 'main';
  private model: PauseModel | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: PauseActions,
    private readonly bindings: KeyBindings,
    private readonly controls: ControlsPanel
  ) {
    this.overlay = create(parent, 'div');
    this.overlay.className = 'pause-menu';
    this.overlay.hidden = true;
  }

  show(model: PauseModel): void {
    this.model = model;
    this.overlay.replaceChildren();
    this.overlay.hidden = false;
    if (this.view === 'controls') {
      this.controls.open(this.overlay, () => this.back());
      return;
    }
    const panel = create(this.overlay, 'div');
    panel.className = 'pause-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Pause menu');
    create(panel, 'h2', 'Paused');
    create(panel, 'p', model.message).className = 'pause-message';
    if(model.endless)create(panel,'p',`Highest: ${formatHeight(model.heightScore??0)}  |  Best: ${formatHeight(model.topScore??0)}`);

    const main = create(panel, 'div');
    main.className = 'pause-buttons';
    const hint = (action: Action): string => ` (${this.bindings.short(action)})`;
    const resume = button(main, 'Resume (Esc)', () => this.actions.resume());
    const reset = button(main, `${model.endless?'Reset run':'Reset level'}${hint('reset')}`, () => this.actions.resetLevel());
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
    if (this.actions.exit) button(main, 'Main menu', () => this.actions.exit?.());
    button(main, 'Controls', () => {
      this.view = 'controls';
      this.show(model);
    });

    const seedOptions = create(panel, 'div');
    seedOptions.className = 'pause-buttons';
    if(!model.endless){
    const loop = button(
      seedOptions,
      `Loop current seed: ${model.looping ? 'On' : 'Off'}${hint('loop')}`,
      () => this.actions.toggleLoop()
    );
    loop.setAttribute('aria-pressed', String(model.looping));
    const advance = button(
      seedOptions,
      `Instant next tower: ${model.autoAdvance ? 'On' : 'Off'}`,
      () => this.actions.toggleAutoAdvance()
    );
    advance.setAttribute('aria-pressed', String(model.autoAdvance));
    const ghost = button(
      seedOptions,
      `Ghost of your best run: ${model.ghost ? 'On' : 'Off'}${hint('ghost')}`,
      () => this.actions.toggleGhost()
    );
    ghost.setAttribute('aria-pressed', String(model.ghost));
    }
    button(seedOptions, `Save current seed (${model.seed})`, () =>
      this.actions.saveSeed(model.seed)
    );

    this.addSeedForm(panel);
    if(!model.endless)this.addFastestList(panel, model.fastest);
    this.addSavedList(panel, model.saved);
    this.addGuide();
    if (model.canResume) resume.focus();
  }

  /** Leaves the controls screen. False when it was not showing. */
  back(): boolean {
    if (this.view !== 'controls' || !this.model) return false;
    this.view = 'main';
    this.controls.close();
    this.show(this.model);
    return true;
  }

  hide(): void {
    this.view = 'main';
    this.controls.close();
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
  }

  dispose(): void {
    this.controls.close();
    this.overlay.remove();
  }

  private addGuide(): void {
    const guide = create(this.overlay, 'aside');
    guide.className = 'pause-guide';
    guide.setAttribute('aria-label', 'How to play');
    create(guide, 'h2', 'How to play');
    if(this.model?.endless){
      create(guide,'h3','Endless ascent');
      create(guide,'p','Climb the ladder connections into the next section. Your highest block height is saved as the score. Spikes and swinging hazards end the run unless shielded. Falling below the retained sections or into lava ends the run.');
    }
    for (const { title, tips } of guideSections((action) => this.bindings.label(action))) {
      if(this.model?.endless&&title==='Speedrunning')continue;
      create(guide, 'h3', title);
      const list = create(guide, 'dl');
      for (const [name, explanation] of tips) {
        if(this.model?.endless&&(name==='Portals'||name==='Spikes'))continue;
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
