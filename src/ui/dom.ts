/** Element helpers shared by the menu screens. */

export function create<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  text = ''
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.appendChild(node);
  return node;
}

export function button(
  parent: HTMLElement,
  label: string,
  onClick: () => void
): HTMLButtonElement {
  const node = create(parent, 'button', label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}
