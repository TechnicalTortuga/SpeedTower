/** Keeps loading feedback over the title scene while generation and meshing finish. */
export class LoadingOverlay {
  private readonly root = document.createElement('div');

  constructor(parent: HTMLElement) {
    this.root.className = 'loading-overlay';
    this.root.hidden = true;
    this.root.setAttribute('role', 'status');
    this.root.setAttribute('aria-live', 'polite');
    const spinner = document.createElement('span');
    spinner.className = 'loading-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = 'Loading Tower…';
    this.root.append(spinner, label);
    parent.appendChild(this.root);
  }

  show(visible: boolean): void { this.root.hidden = !visible; }
  dispose(): void { this.root.remove(); }
}
