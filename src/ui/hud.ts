import type { BoostKind } from '../boosts/inventory';
import type { Action, KeyBindings } from '../player/keybindings';
import type { BestTimes, FastestTime } from '../run/storage';

const BOOST_NAMES: Record<BoostKind, string> = { speed: 'Speed', jump: 'Jump' };
const TOAST_MILLISECONDS = 2200;

export function formatTime(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const pad = (value: number, length: number): string => String(value).padStart(length, '0');
  return `${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(total % 1000, 3)}`;
}

/** "−0.31" when ahead of the ghost and "+0.42" when behind it. */
export function formatDelta(milliseconds: number): string {
  const sign = milliseconds < 0 ? '−' : '+';
  return `${sign}${(Math.abs(milliseconds) / 1000).toFixed(2)}`;
}

/** "Best 00:12.345", with times from paused attempts listed separately. */
export function formatBest(times: BestTimes): string {
  const parts: string[] = [];
  if (times.clean !== undefined) parts.push(formatTime(times.clean));
  if (times.paused !== undefined) parts.push(`${formatTime(times.paused)} (paused)`);
  return `Best ${parts.join(' · ') || '—'}`;
}

function formatOverall(overall: FastestTime | null): string {
  if (!overall) return 'All-time best —';
  return `All-time best ${formatTime(overall.milliseconds)} (seed ${overall.seed})`;
}

export interface HudModel {
  level: number;
  endless?:{peak:number;best:number;lava?:number};
  seed: number;
  looping: boolean;
  levelMilliseconds: number;
  runMilliseconds: number;
  /** Time behind the ghost at the latest new height; null with nothing to compare. */
  ghostDeltaMilliseconds: number | null;
  best: BestTimes;
  /** Fastest clean level time of any seed. */
  overall: FastestTime | null;
  height: number;
  slots: readonly (BoostKind | null)[];
  shield: boolean;
  invincibleSeconds: number;
  /** Length of the current bunny hop chain. */
  hops: number;
  effects: readonly { kind: BoostKind; seconds: number }[];
  /** Large centred notice, such as a loading message. */
  notice: string;
}

function element(parent: HTMLElement, className: string): HTMLDivElement {
  const node = document.createElement('div');
  node.className = className;
  parent.appendChild(node);
  return node;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly fields: Record<
    'time' | 'delta' | 'run' | 'level' | 'best' | 'overall' | 'items' | 'toast' | 'notice',
    HTMLDivElement
  >;
  private readonly help: HTMLDivElement;
  private toastTimer = 0;

  constructor(
    parent: HTMLElement,
    private readonly bindings: KeyBindings,
    private readonly endless=false
  ) {
    this.root = element(parent, 'hud');
    const timing = element(this.root, 'hud-timing');
    this.fields = {
      time: element(timing, 'hud-time'),
      delta: element(timing, 'hud-delta'),
      run: element(timing, 'hud-line'),
      level: element(timing, 'hud-line'),
      best: element(timing, 'hud-line'),
      overall: element(timing, 'hud-line'),
      items: element(this.root, 'hud-items'),
      toast: element(this.root, 'hud-toast'),
      notice: element(this.root, 'hud-notice'),
    };
    this.help = element(this.root, 'hud-help');
    this.showKeys();
  }

  /** Rewrites the help line; call after the key bindings change. */
  showKeys(): void {
    const key = (action: Action): string => this.bindings.short(action);
    this.help.textContent = [
      `${key('left')}/${key('right')} move`,
      `${key('sprint')} sprint`,
      `${key('jump')} jump (hold for height, also off walls)`,
      `${key('up')}/${key('down')} climb`,
      `${key('down')} drop through / fast fall`,
      `${key('boost1')}/${key('boost2')} boosts`,
      `${key('reset')} ${this.endless?'restart run':'reset'}`,
      ...(this.endless?[]:[`${key('loop')} loop seed`,`${key('ghost')} ghost`]),
      'Esc pause',
      'F3 stats',
    ].join(' · ');
  }

  update(model: HudModel): void {
    this.set('time', formatTime(model.levelMilliseconds));
    const delta = model.ghostDeltaMilliseconds;
    this.set('delta', delta === null ? '' : `Ghost ${formatDelta(delta)}`);
    const pace = delta !== null && delta > 0 ? 'behind' : 'ahead';
    if (this.fields.delta.dataset.pace !== pace) this.fields.delta.dataset.pace = pace;
    this.set('run', `Run ${formatTime(model.runMilliseconds)}`);
    this.set(
      'level',
      `${model.endless?'Section':'Level'} ${model.level} · Seed ${model.seed} · Height ${Math.floor(model.height)}${
        model.looping ? ' · Looping' : ''
      }`
    );
    this.set('best',model.endless?`Highest this run: ${model.endless.peak}`:`This seed: ${formatBest(model.best)}`);
    this.set('overall',model.endless?`Top score: ${model.endless.best}${model.endless.lava===undefined?'':`  · Lava: ${Math.floor(model.endless.lava)}`}`:formatOverall(model.overall));

    const slot = (key: string, kind: BoostKind | null | undefined): string =>
      `[${key}] ${kind ? BOOST_NAMES[kind] : '—'}`;
    const items = [
      slot(this.bindings.short('boost1'), model.slots[0]),
      slot(this.bindings.short('boost2'), model.slots[1]),
      model.shield ? 'Shield ready' : 'No shield',
      ...(model.invincibleSeconds > 0
        ? [`Invincible ${model.invincibleSeconds.toFixed(1)}s`]
        : []),
      ...model.effects.map(
        (effect) => `${BOOST_NAMES[effect.kind]} ${effect.seconds.toFixed(1)}s`
      ),
      ...(model.hops > 0 ? [`Hop ×${model.hops}`] : []),
    ];
    this.set('items', items.join('   '));
    this.set('notice', model.notice);
  }

  toast(message: string): void {
    window.clearTimeout(this.toastTimer);
    this.set('toast', message);
    this.toastTimer = window.setTimeout(() => this.set('toast', ''), TOAST_MILLISECONDS);
  }

  dispose(): void {
    window.clearTimeout(this.toastTimer);
    this.root.remove();
  }

  /** Writes only on change to avoid per-frame layout work. */
  private set(field: keyof Hud['fields'], text: string): void {
    const node = this.fields[field];
    if (node.textContent !== text) node.textContent = text;
  }
}
