/** Performance panel in the top-right corner. */

/** Span the frame statistics describe. */
const WINDOW_MS = 1000;
const REFRESH_MS = 250;
/** Longer gaps come from a hidden tab rather than a slow frame. */
const MAX_FRAME_MS = 1000;

export interface FrameSample {
  /** Time since the previous frame. */
  frameMs: number;
  simulationMs: number;
  renderMs: number;
}

export interface FrameSummary {
  fps: number;
  averageFrameMs: number;
  worstFrameMs: number;
  averageSimulationMs: number;
  averageRenderMs: number;
}

export interface LevelMetrics {
  width: number;
  height: number;
  depth: number;
  mapBytes: number;
  generationMs: number;
  meshBytes: number;
  meshBuildMs: number;
  worstMeshStepMs: number;
}

export interface GameMetrics {
  level: LevelMetrics | null;
  /** Progress of the level being prepared. */
  next: string;
  /** Time the latest level swap took, or null before the first one. */
  swapMs: number | null;
}

export interface RendererMetrics {
  drawCalls: number;
  triangles: number;
  geometries: number;
  programs: number;
}

/** Frame timings over a rolling one-second window. */
export class FrameStats {
  private samples: (FrameSample & { time: number })[] = [];

  add(time: number, sample: FrameSample): void {
    if (sample.frameMs <= 0 || sample.frameMs > MAX_FRAME_MS) return;
    this.samples.push({ ...sample, time });
    const oldest = time - WINDOW_MS;
    while (this.samples.length > 0 && this.samples[0]!.time < oldest) this.samples.shift();
  }

  summary(): FrameSummary | null {
    const count = this.samples.length;
    if (count === 0) return null;
    const total = (key: keyof FrameSample): number =>
      this.samples.reduce((sum, sample) => sum + sample[key], 0);
    const frameTotal = total('frameMs');
    return {
      fps: (count * 1000) / frameTotal,
      averageFrameMs: frameTotal / count,
      worstFrameMs: Math.max(...this.samples.map((sample) => sample.frameMs)),
      averageSimulationMs: total('simulationMs') / count,
      averageRenderMs: total('renderMs') / count,
    };
  }
}

const kilobytes = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;
const milliseconds = (value: number): string => `${value.toFixed(2)} ms`;

export function formatMetrics(
  frames: FrameSummary | null,
  renderer: RendererMetrics,
  game: GameMetrics,
  heapBytes: number | null
): string {
  const { level } = game;
  const rows: [string, string][] = [
    ['FPS', frames ? frames.fps.toFixed(0) : '—'],
    ['Frame avg', frames ? milliseconds(frames.averageFrameMs) : '—'],
    ['Frame worst', frames ? milliseconds(frames.worstFrameMs) : '—'],
    ['Simulation', frames ? milliseconds(frames.averageSimulationMs) : '—'],
    ['Render (CPU)', frames ? milliseconds(frames.averageRenderMs) : '—'],
    ['Draw calls', String(renderer.drawCalls)],
    ['Triangles', renderer.triangles.toLocaleString('en-US')],
    ['Geometries', String(renderer.geometries)],
    ['Shaders', String(renderer.programs)],
    ['Map size', level ? `${level.width}×${level.height}×${level.depth}` : '—'],
    ['Map data', level ? kilobytes(level.mapBytes) : '—'],
    ['Mesh buffers', level ? kilobytes(level.meshBytes) : '—'],
    ['Generation', level ? milliseconds(level.generationMs) : '—'],
    ['Mesh build', level ? milliseconds(level.meshBuildMs) : '—'],
    ['Worst step', level ? milliseconds(level.worstMeshStepMs) : '—'],
    ['Next level', game.next],
    ['Last swap', game.swapMs === null ? '—' : milliseconds(game.swapMs)],
    ['JS heap', heapBytes === null ? 'n/a' : `${(heapBytes / 1048576).toFixed(1)} MB`],
  ];
  return rows.map(([label, value]) => `${label.padEnd(13)}${value.padStart(13)}`).join('\n');
}

/** Non-standard, so only some browsers report it. */
function usedHeapBytes(): number | null {
  const { memory } = performance as Performance & { memory?: { usedJSHeapSize: number } };
  return memory?.usedJSHeapSize ?? null;
}

export class DebugHud {
  private readonly panel = document.createElement('pre');
  private readonly frames = new FrameStats();
  private lastFrame: number | null = null;
  private lastRefresh = -Infinity;

  constructor(parent: HTMLElement) {
    this.panel.className = 'debug-hud';
    this.panel.hidden = true;
    parent.appendChild(this.panel);
  }

  toggle(): void {
    this.panel.hidden = !this.panel.hidden;
    this.lastRefresh = -Infinity;
  }

  /** Call once per frame. The sources are only read when the text is refreshed. */
  frame(
    time: number,
    work: Omit<FrameSample, 'frameMs'>,
    read: () => { renderer: RendererMetrics; game: GameMetrics }
  ): void {
    if (this.lastFrame !== null) {
      this.frames.add(time, { ...work, frameMs: time - this.lastFrame });
    }
    this.lastFrame = time;
    if (this.panel.hidden || time - this.lastRefresh < REFRESH_MS) return;
    this.lastRefresh = time;
    const { renderer, game } = read();
    this.panel.textContent = formatMetrics(
      this.frames.summary(),
      renderer,
      game,
      usedHeapBytes()
    );
  }

  dispose(): void {
    this.panel.remove();
  }
}
