import './style.css';
import { createScene } from './rendering/scene';

const container = document.querySelector<HTMLElement>('#scene-root');
if (!container) throw new Error('Missing #scene-root');

const view = createScene(container);
view.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => view.dispose());
}
