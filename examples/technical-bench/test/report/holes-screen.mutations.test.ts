import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { checkNamesUnchecked, holeEffectsShown, holeProducersShown, showsEffect } from '../../../../tools/report-mutations/holes-screen';
import { reportMutations } from '../../../../tools/report-mutations/report-suite';

const bench = reportMutations('examples/technical-bench');

const REPLACE = 'Replace a notice of the catalog';
const WITHDRAW = 'catalog:tokens:withdrawNotice';
const POST = 'catalog:tokens:postNotice';

const withdrawalUnchecked = bench.mutate('A notice replaces the previous one').without('the catalog withdraws the notice "spring"').alone();
const replacementUnchecked = bench
  .mutate('A notice replaces the previous one')
  .without('the catalog withdraws the notice "spring"')
  .without('the catalog receives the notice "summer"')
  .alone();

beforeAll(() => bench.play(), 10 * 60_000);
afterAll(() => bench.cleanUp());

describe('two commands of one external API in one use case, each checked', () => {
  it('leaves no hole', () => {
    expect(holeEffectsShown(bench.report, REPLACE)).toEqual([]);
  });
});

describe('an operation left unchecked beside another operation of the same API the same scenario checks', () => {
  it('is a hole of the use case, the checked operation is not, and check names the scenario with it', () => {
    const model = withdrawalUnchecked.firstAloneRun.model;

    expect(holeEffectsShown(model, REPLACE)).toHaveLength(1);
    expect(showsEffect(holeEffectsShown(model, REPLACE), WITHDRAW)).toBe(true);
    expect(holeProducersShown(model, REPLACE)).toEqual([withdrawalUnchecked.name]);
    expect(checkNamesUnchecked(withdrawalUnchecked.firstAloneRun.printed.check, withdrawalUnchecked.name, WITHDRAW)).toBe(true);
  });
});

describe('an operation left unchecked beside another operation of the same API another scenario checks', () => {
  it('is a hole of the use case, and the operation the other scenario checks is not', () => {
    const effects = holeEffectsShown(replacementUnchecked.firstAloneRun.model, REPLACE);

    expect(effects).toHaveLength(1);
    expect(showsEffect(effects, WITHDRAW)).toBe(true);
    expect(showsEffect(effects, POST)).toBe(false);
  });
});
