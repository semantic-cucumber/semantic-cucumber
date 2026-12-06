import { describe, expect, it } from 'vitest';
import { phaseOf, stepPlaceOf, type GherkinDocumentLike } from '../../../src/runtime/observation/step-place';

const step = (id: string, line: number) => ({ id, location: { line } });

const document: GherkinDocumentLike = {
  feature: {
    children: [
      { background: { steps: [step('b1', 4)] } },
      { scenario: { steps: [step('s1', 7), step('s2', 8)] } },
      { rule: { children: [{ background: { steps: [step('rb1', 12)] } }, { scenario: { steps: [step('r1', 15)] } }] } },
    ],
  },
};

describe('where a played step is written in its feature', () => {
  it('is the line of its step, a scenario’s', () => {
    expect(stepPlaceOf(document, ['s2'])).toEqual({ line: 8, fromBackground: false });
  });

  it('is the line in the Background for a step the Background gave the scenario', () => {
    expect(stepPlaceOf(document, ['b1'])).toEqual({ line: 4, fromBackground: true });
  });

  it('is found inside a rule, its own Background included', () => {
    expect(stepPlaceOf(document, ['rb1'])).toEqual({ line: 12, fromBackground: true });
    expect(stepPlaceOf(document, ['r1'])).toEqual({ line: 15, fromBackground: false });
  });

  it('is the outline’s step line for a step of an example row, whose second id is the row’s', () => {
    expect(stepPlaceOf(document, ['s1', 'row-3'])).toEqual({ line: 7, fromBackground: false });
  });

  it('is unknown for a step the document does not hold', () => {
    expect(stepPlaceOf(document, ['nowhere'])).toBeUndefined();
    expect(stepPlaceOf(undefined, ['s1'])).toBeUndefined();
  });
});

describe('the phase of a played step', () => {
  it('follows the keyword Cucumber resolved: Context, Action, Outcome', () => {
    expect(phaseOf('Context', undefined)).toBe('given');
    expect(phaseOf('Action', 'given')).toBe('when');
    expect(phaseOf('Outcome', 'when')).toBe('then');
  });

  it('is the step before’s for a step written with *, a given when it opens the scenario', () => {
    expect(phaseOf('Unknown', 'when')).toBe('when');
    expect(phaseOf('Unknown', undefined)).toBe('given');
  });
});
