/** How far up the level the player and their ghost are, down the right edge. */
import { formatHeight } from './format_height';

/** Share of the climb from the start portal to the exit portal, from 0 to 1. */
export function climbProgress(y: number, startY: number, exitY: number): number {
  if (exitY <= startY) return 0;
  return Math.min(1, Math.max(0, (y - startY) / (exitY - startY)));
}

function element(parent: HTMLElement, className: string): HTMLDivElement {
  const node = document.createElement('div');
  node.className = className;
  parent.appendChild(node);
  return node;
}

/** Percentages are rounded so the page only changes when the bar visibly would. */
const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;

export class HeightBar {
  private readonly root: HTMLDivElement;
  private readonly label: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly ghost: HTMLDivElement;
  private shown = '';

  constructor(parent: HTMLElement) {
    this.root = element(parent, 'height-bar');
    this.root.setAttribute('aria-label', 'Height toward the exit');
    this.label = element(this.root, 'height-bar-label');
    const track = element(this.root, 'height-bar-track');
    this.fill = element(track, 'height-bar-fill');
    this.ghost = element(track, 'height-bar-ghost');
    this.ghost.hidden = true;
  }

  /** `ghost` is null when there is no ghost to mark. */
  update(player: number, ghost: number | null): void {
    const height = percent(player);
    const marker = ghost === null ? '' : percent(ghost);
    const shown = `${height} ${marker}`;
    if (shown === this.shown) return;
    this.shown = shown;
    this.label.textContent = `${Math.floor(player * 100)}%`;
    this.fill.style.height = height;
    this.ghost.hidden = ghost === null;
    this.ghost.style.bottom = marker;
  }

  updateEndless(height:number,best:number):void{
    const scale=Math.max(72,height,best)+8;
    this.root.setAttribute('aria-label','Current height and top score');
    this.update(height/scale,best>0?best/scale:null);
    this.label.textContent=formatHeight(height);
  }

  dispose(): void {
    this.root.remove();
  }

  setVisible(visible: boolean): void { this.root.hidden = !visible; }
}
