const MAX_SEED = 0xffffffff;

export class InvalidSeedError extends Error {
  override readonly name = 'InvalidSeedError';
}

export function isSeed(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_SEED
  );
}

export function parseSeed(text: string): number {
  const trimmed = text.trim();
  const seed = /^\d{1,10}$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  if (!isSeed(seed)) {
    throw new InvalidSeedError(`Enter a whole number from 0 to ${MAX_SEED}.`);
  }
  return seed;
}

/** Seed of the following level, so a whole run repeats from its first seed. */
export function nextSeed(seed: number): number {
  let mixed = (seed + 0x9e3779b9) >>> 0;
  mixed = Math.imul(mixed ^ (mixed >>> 16), 0x21f0aaad);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x735a2d97);
  return (mixed ^ (mixed >>> 15)) >>> 0;
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
