import type { Selection } from '../fact-checks/collection-checks';

export type ProofNature = 'selection' | 'derived' | 'mixed';

const WEAKNESS: Readonly<Record<ProofNature, number>> = { selection: 0, derived: 1, mixed: 2 };

export interface AttemptReading {
  readonly source: string;
}

export interface Provenance {
  readonly reading: AttemptReading;
  readonly path: readonly string[];
  readonly nature: ProofNature;
  /** Set on what `where` kept, and lost at the next step: what a later selection leaves out is not what `where` did. */
  readonly selection?: Selection;
}

// A new object at each attempt, compared by identity: a value kept from an earlier attempt, or from another play of
// the same phrase, is told apart from what this attempt read.
export function readingOf(source: string): AttemptReading {
  return { source };
}

export function rootProvenance(reading: AttemptReading): Provenance {
  return { reading, path: [], nature: 'selection' };
}

export function isWholeReading({ path }: Provenance): boolean {
  return path.length === 0;
}

export function stepInto({ reading, path, nature }: Provenance, step: string): Provenance {
  return { reading, path: [...path, step], nature };
}

// Two `where` in a row are one selection among what the first one read: what they left out is told the same way
// whichever comes first.
export function selectedAmong(provenance: Provenance, step: string, among: readonly unknown[], expected: unknown): Provenance {
  const earlier = provenance.selection;
  return { ...stepInto(provenance, step), selection: { among: earlier?.among ?? among, criteria: [...(earlier?.criteria ?? []), expected] } };
}

export function weakened(provenance: Provenance, nature: ProofNature): Provenance {
  return { ...provenance, nature: weakestOf(provenance.nature, nature) };
}

export function weakestOf(...natures: readonly ProofNature[]): ProofNature {
  return natures.reduce((weakest, nature) => (WEAKNESS[nature] > WEAKNESS[weakest] ? nature : weakest), 'selection');
}

export function describeProvenance({ reading, path }: Provenance): string {
  return path.length === 0 ? reading.source : `${reading.source}, ${path.join('')}`;
}
