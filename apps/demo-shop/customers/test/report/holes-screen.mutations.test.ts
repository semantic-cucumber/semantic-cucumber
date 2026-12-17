import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { checkNamesUnchecked, holeEffectsShown, holeProducersShown, showsEffect } from '../../../../../tools/report-mutations/holes-screen';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

const customers = reportMutations('apps/demo-shop/customers', { stack: 'mysql,kafka' });

beforeAll(() => customers.play(), 30 * 60_000);
afterAll(() => customers.cleanUp());

describe('a message only another use case checks on the same topic', () => {
  it('is a hole of the use case that sent it, produced by its scenario, and named by check', () => {
    expect(showsEffect(holeEffectsShown(customers.report, 'Delete my account'), 'bus:customers')).toBe(true);
    expect(holeProducersShown(customers.report, 'Delete my account')).toEqual(['A customer deletes the account']);
    expect(checkNamesUnchecked(customers.printedBy('as-written-1').check, 'A customer deletes the account', 'bus:customers')).toBe(true);
  });
});
