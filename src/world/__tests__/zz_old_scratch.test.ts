import { it } from 'vitest';
import { generateStage } from '../zz_old/generator';

it('times the previous generator', () => {
  const times: number[] = [];
  for (let seed = 0; seed < 300; seed += 1) {
    const started = performance.now();
    generateStage(seed, { width: 50, height: 50 });
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  console.log('old', times[150], times[299]);
}, 600_000);
