/**
 * Cryptographically uniform random integer in [0, maxExclusive).
 * Ensures selection never depends on item position or list order.
 */
export function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  if (maxExclusive === 1) return 0;

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const maxUint32 = 0xffffffff;
    const limit = maxUint32 - (maxUint32 % maxExclusive);
    const buffer = new Uint32Array(1);
    let rand = 0;
    do {
      crypto.getRandomValues(buffer);
      rand = buffer[0];
    } while (rand >= limit);
    return rand % maxExclusive;
  }

  return Math.floor(Math.random() * maxExclusive);
}

/**
 * Uniform random float in [0, 1).
 */
export function secureRandomFloat(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0] / (0xffffffff + 1);
  }
  return Math.random();
}

/**
 * Unbiased Fisher-Yates shuffle using crypto randomness.
 */
export function secureShuffle<T>(array: readonly T[]): T[] {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  return copy;
}

/**
 * Pick `count` unique items uniformly at random without replacement.
 */
export function pickUniqueRandomIndices(total: number, count: number): number[] {
  const clamped = Math.min(total, Math.max(0, count));
  if (clamped === 0) return [];

  // For small picks from very large arrays, use partial Fisher-Yates via Map
  // to avoid O(N) full-array allocation when N is huge (e.g., 50,000).
  const swapped = new Map<number, number>();
  const result: number[] = [];

  for (let i = 0; i < clamped; i++) {
    const randOffset = secureRandomInt(total - i);
    const pickPos = i + randOffset;

    const valAtPick = swapped.get(pickPos) ?? pickPos;
    const valAtI = swapped.get(i) ?? i;

    swapped.set(pickPos, valAtI);
    result.push(valAtPick);
  }

  return result;
}
