import type { StepBody, StepInput } from '../steps/phrase-step';

/** One facet of a fact: what the fact is in one system. */
export interface Facet {
  readonly system: string;
  readonly apply: StepBody;
}

/** What a facet returned, with the system it applied in. */
export interface AppliedFacet {
  readonly system: string;
  readonly returned: unknown;
}

/**
 * The facets of a setup fact, one per system, applied in the order written. They are collected after
 * the step is registered (`.applyIn` chains on it), and before the first scenario plays it.
 */
export class FactFacets {
  private readonly facets: Facet[] = [];

  constructor(private readonly describedAs: string) {}

  add(facet: Facet): void {
    if (this.facets.some((known) => known.system === facet.system)) {
      throw new Error(
        `${this.describedAs} applies twice in "${facet.system}": two facets of one fact in one system are one facet. ` +
          'Write them in a single applyIn.',
      );
    }
    this.facets.push(facet);
  }

  /** A fact without facet would do nothing, silently. */
  requireOne(): void {
    if (this.facets.length > 0) return;
    throw new Error(
      `${this.describedAs} declares a fact and applies it nowhere. Chain one .applyIn(system, (system, { … }) => …) ` +
        'per system the fact lives in.',
    );
  }

  /** The first facet that fails stops the step: the next ones would build on a fact half set. */
  async applyAll(self: unknown, input: StepInput): Promise<AppliedFacet[]> {
    this.requireOne();
    const applied: AppliedFacet[] = [];
    for (const facet of this.facets) applied.push({ system: facet.system, returned: await facet.apply.call(self, input) });
    return applied;
  }
}
