import { describe, expect, it } from 'vitest';
import { formatMetrics, FrameStats } from '../debug_hud';

const RENDERER = { drawCalls: 14, triangles: 52000, geometries: 20, programs: 5 };

describe('frame statistics', () => {
  it('summarises the last second of frames', () => {
    const stats = new FrameStats();
    expect(stats.summary()).toBeNull();
    stats.add(0, { frameMs: 100, simulationMs: 9, renderMs: 9 });
    for (let time = 1100; time <= 2000; time += 20) {
      const frameMs = time === 1500 ? 40 : 20;
      stats.add(time, { frameMs, simulationMs: 1, renderMs: 2 });
    }
    const summary = stats.summary()!;
    expect(summary.worstFrameMs).toBe(40);
    expect(summary.fps).toBeCloseTo(1000 / summary.averageFrameMs, 5);
    expect(summary.averageSimulationMs).toBe(1);
    expect(summary.averageRenderMs).toBe(2);
  });

  it('ignores the gap left by a hidden tab', () => {
    const stats = new FrameStats();
    stats.add(0, { frameMs: 5000, simulationMs: 0, renderMs: 0 });
    expect(stats.summary()).toBeNull();
  });
});

describe('metrics text', () => {
  it('reports map data in kilobytes', () => {
    const text = formatMetrics(
      null,
      RENDERER,
      {
        level: {
          width: 50,
          height: 50,
          depth: 4,
          mapBytes: 10000,
          generationMs: 12,
          meshBytes: 2048,
          meshBuildMs: 8,
          worstMeshStepMs: 3,
        },
        next: 'ready',
        swapMs: null,
      },
      null
    );
    expect(text).toMatch(/Map data\s+9\.8 KB/);
    expect(text).toMatch(/Mesh buffers\s+2\.0 KB/);
    expect(text).toMatch(/JS heap\s+n\/a/);
  });
});
