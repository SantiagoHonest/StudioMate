/** mulberry32: small, fast and reproducible. Same seed, same music. Not for anything secret. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A value in [-1, 1]. */
export const spread = (random: () => number): number => random() * 2 - 1;

/** Roughly normal in [-1, 1]: small deviations are common, big ones rare (like a player). */
export const gentleSpread = (random: () => number): number =>
  (random() + random() + random() - 1.5) / 1.5;

export const pick = <T>(random: () => number, items: readonly T[]): T => {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick from an empty list');
  return item;
};
