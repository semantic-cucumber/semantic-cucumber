export interface Pairing {
  /** Expected items left without an observed item of their own, in order. */
  readonly unpairedExpected: readonly number[];
  /** Observed items no expected item claimed, in order. */
  readonly unpairedObserved: readonly number[];
}

/**
 * The largest one-to-one pairing of expected items with observed ones (augmenting paths).
 *
 * Greedy would fail wrongly: taking for the first expected item the observed one only the second
 * can use leaves the second unpaired while a full pairing exists.
 */
export function pairOneToOne(
  expectedCount: number,
  observedCount: number,
  matches: (expected: number, observed: number) => boolean,
): Pairing {
  const candidates = Array.from({ length: expectedCount }, (_, expected) =>
    Array.from({ length: observedCount }, (_, observed) => observed).filter((observed) => matches(expected, observed)),
  );
  const holderOf = new Map<number, number>();

  const claim = (expected: number, visited: Set<number>): boolean => {
    for (const observed of candidates[expected] ?? []) {
      if (visited.has(observed)) continue;
      visited.add(observed);
      const holder = holderOf.get(observed);
      if (holder === undefined || claim(holder, visited)) {
        holderOf.set(observed, expected);
        return true;
      }
    }
    return false;
  };

  const unpairedExpected: number[] = [];
  for (let expected = 0; expected < expectedCount; expected += 1) {
    if (!claim(expected, new Set())) unpairedExpected.push(expected);
  }
  const unpairedObserved = Array.from({ length: observedCount }, (_, observed) => observed).filter(
    (observed) => !holderOf.has(observed),
  );
  return { unpairedExpected, unpairedObserved };
}
