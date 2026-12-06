import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { SCENARIO_BUS_BOUND_MS } from '@semantic-cucumber/system';
import { BUS_SETTLE_BOUND_MS, formatLateBuses } from '../../../src/runtime/observation/bus-settling';

const en = createTranslator(CATALOGS.en, 'en');

describe('formatLateBuses', () => {
  it('says nothing when every bus delivered in time', () => {
    expect(formatLateBuses([], en)).toBe('');
  });

  it('names the late scenarios and the bound they ran past', () => {
    const notice = formatLateBuses(['A customer deletes the account'], en);

    expect(notice).toContain('1 scenario still had bus messages on their way');
    expect(notice).toContain(`${BUS_SETTLE_BOUND_MS} ms`);
    expect(notice).toContain('A customer deletes the account');
  });

  it('names three scenarios at most, and counts them all', () => {
    const notice = formatLateBuses(['a', 'b', 'c', 'd'], en);

    expect(notice).toContain('4 scenarios');
    expect(notice).toContain('(a, b, c, …)');
  });
});

// The bus contract proves an engine within the bound a run waits: a contract with another bound would prove nothing.
describe('the bound a scenario waits for its buses', () => {
  it('is the one the bus contract proves an engine within', () => {
    expect(BUS_SETTLE_BOUND_MS).toBe(SCENARIO_BUS_BOUND_MS);
  });
});
