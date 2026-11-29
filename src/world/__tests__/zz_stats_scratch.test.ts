import { it } from 'vitest';
import { BlockType } from '../block_types';
import { generateStage } from '../generator';
import { movesToExit } from '../reachability';

it('prints tower statistics', () => {
  const width = 50;
  const height = 72;
  const seeds = 300;
  let failed = 0;
  let empty = 0;
  let faster = 0;
  let pads = 0;
  let crumbles = 0;
  let chests = 0;
  let moves = 0;
  let fast = 0;
  let blocks = 0;
  const times: number[] = [];
  const where: string[] = [];
  for (let seed = 0; seed < seeds; seed += 1) {
    const started = performance.now();
    let stage;
    try {
      stage = generateStage(seed, { width, height });
    } catch {
      failed += 1;
      continue;
    }
    times.push(performance.now() - started);
    let hole = '';
    for (let y = 3; y + 6 <= height - 1 && !hole; y += 1) {
      for (let x = 0; x < width && !hole; x += 1) {
        let occupied = false;
        for (let i = 0; i < 60 && !occupied; i += 1) {
          occupied = stage.getVoxel(x + (i % 10), y + Math.floor(i / 10), 1) !== BlockType.AIR;
        }
        if (!occupied) hole = `${seed}:${x},${y}`;
      }
    }
    if (hole) {
      empty += 1;
      where.push(hole);
    }
    const base = movesToExit(stage)!;
    const quick = movesToExit(stage, { allowShortcuts: true })!;
    moves += base;
    fast += quick;
    if (quick < base) faster += 1;
    if (stage.voxels.includes(BlockType.BOUNCE_PAD)) pads += 1;
    if (stage.voxels.includes(BlockType.CRUMBLE_PLATFORM)) crumbles += 1;
    if (stage.entities.filter((e) => e.type === BlockType.CHEST).length === 4) chests += 1;
    blocks += stage.voxels.filter((v) => v !== 0).length;
  }
  times.sort((a, b) => a - b);
  const made = seeds - failed;
  console.log(
    JSON.stringify({
      failed,
      empty,
      faster,
      pads,
      crumbles,
      chests,
      moves: moves / made,
      fast: fast / made,
      blocks: blocks / made,
      medianMs: times[Math.floor(made / 2)],
      worstMs: times[made - 1],
      where: where.slice(0, 8),
    })
  );
}, 600_000);
