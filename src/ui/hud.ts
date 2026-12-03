import type { BoostKind } from '../boosts/inventory';
import type { KeyBindings } from '../player/keybindings';
import type { BestTimes, FastestTime } from '../run/storage';
import { formatHeight } from './format_height';

const BOOST_NAMES: Record<BoostKind, string> = { speed: 'Speed', jump: 'Jump' };
const TOAST_MILLISECONDS = 2200;

/** Consistent title case and one emphatic ending for gameplay event notices. */
export function formatEventMessage(message: string): string {
  const text = message.trim().replace(/[.!?]+$/, '');
  return text ? text.replace(/(^|[\s:·—(-])([a-z])/g, (_, prefix: string, letter: string) => prefix + letter.toUpperCase()) + '!' : '';
}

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
  return `All-time best ${formatTime(overall.milliseconds)}`;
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
  countdown?: string;
  timerCentered?: boolean;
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
    'time' | 'delta' | 'location' | 'best' | 'overall' | 'items' | 'toast' | 'notice',
    HTMLDivElement
  >;
  private toastTimer = 0;

  constructor(
    parent: HTMLElement,
    private readonly bindings: KeyBindings
  ) {
    this.root = element(parent, 'hud');
    const timing = element(this.root, 'hud-timing');
    const time = element(timing, 'hud-time');
    const details = element(timing, 'hud-details');
    this.fields = {
      time,
      delta: element(details, 'hud-delta'),
      location: element(details, 'hud-line'),
      best: element(details, 'hud-line'),
      overall: element(details, 'hud-line'),
      items: element(this.root, 'hud-items'),
      toast: element(this.root, 'hud-toast'),
      notice: element(this.root, 'hud-notice'),
    };
  }

  update(model: HudModel): void {
    this.root.dataset.starting = String(Boolean(model.countdown));
    this.root.dataset.timerPhase = model.countdown && model.countdown !== 'GO!' ? 'countdown' :
      model.timerCentered ? 'center' : 'corner';
    this.set('time', formatTime(model.levelMilliseconds));
    const delta = model.ghostDeltaMilliseconds;
    this.set('delta', delta === null ? '' : `Ghost ${formatDelta(delta)}`);
    const pace = delta !== null && delta > 0 ? 'behind' : 'ahead';
    if (this.fields.delta.dataset.pace !== pace) this.fields.delta.dataset.pace = pace;
    this.set(
      'location',
      `Seed ${model.seed} · Height ${formatHeight(model.height)}${
        model.looping ? ' · Looping' : ''
      }`
    );
    this.set('best',model.endless?`Highest this run: ${formatHeight(model.endless.peak)}`:`This seed: ${formatBest(model.best)}`);
    this.set('overall',model.endless?`Best: ${formatHeight(model.endless.best)}${model.endless.lava===undefined?'':`  · Lava: ${formatHeight(model.endless.lava)}`}`:formatOverall(model.overall));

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
    this.set('notice', model.countdown ?? model.notice);
  }

  toast(message: string): void {
    window.clearTimeout(this.toastTimer);
    this.set('toast', formatEventMessage(message));
    this.toastTimer = window.setTimeout(() => this.set('toast', ''), TOAST_MILLISECONDS);
  }

  dispose(): void {
    window.clearTimeout(this.toastTimer);
    this.root.remove();
  }

  setVisible(visible: boolean): void { this.root.hidden = !visible; }

  /** Writes only on change to avoid per-frame layout work. */
  private set(field: keyof Hud['fields'], text: string): void {
    const node = this.fields[field];
    if (node.textContent !== text) node.textContent = text;
  }
}
