import { describe, expect, it } from 'vitest';
import { describeMismatch, findRoleMismatches } from '../../../src/runtime/diagnostics/role-mismatch';
import type { StepUsage } from '../../../src/runtime/steps/usage-log';
import { CATALOGS, createTranslator } from '../../../src/i18n';

const frenchTranslator = createTranslator(CATALOGS.fr, 'fr');

const usage = (over: Partial<StepUsage> = {}): StepUsage => ({
  pattern: 'an order named {string} exists',
  declared: 'context',
  used: 'context',
  text: 'an order named "Bordeaux" exists',
  scenario: 'Delete an order',
  feature: 'features/order.feature',
  ...over,
});

describe('findRoleMismatches', () => {
  it('reports nothing when declaration and use match', () => {
    expect(findRoleMismatches([usage(), usage({ declared: 'action', used: 'action' })])).toEqual([]);
  });

  it('reports a context used as an outcome', () => {
    const found = findRoleMismatches([usage({ used: 'outcome' })]);

    expect(found).toEqual([
      {
        pattern: 'an order named {string} exists',
        declared: 'context',
        used: 'outcome',
        scenario: 'Delete an order',
        feature: 'features/order.feature',
        occurrences: 1,
      },
    ]);
  });

  it('groups identical uses rather than repeating them', () => {
    const found = findRoleMismatches([
      usage({ used: 'outcome' }),
      usage({ used: 'outcome', scenario: 'Un autre scénario' }),
    ]);

    expect(found).toHaveLength(1);
    expect(found[0]?.occurrences).toBe(2);
    // The first use met serves as the example: it is enough to go and look.
    expect(found[0]?.scenario).toBe('Delete an order');
  });

  it('tells apart two different mismatches on the same sentence', () => {
    const found = findRoleMismatches([
      usage({ used: 'outcome' }),
      usage({ used: 'action' }),
    ]);

    expect(found.map((mismatch) => mismatch.used).sort()).toEqual(['action', 'outcome']);
  });

  it('ranks the most frequent mismatches first', () => {
    const found = findRoleMismatches([
      usage({ pattern: 'rare', used: 'outcome' }),
      usage({ pattern: 'fréquente', used: 'outcome' }),
      usage({ pattern: 'fréquente', used: 'outcome' }),
    ]);

    expect(found.map((mismatch) => mismatch.pattern)).toEqual(['fréquente', 'rare']);
  });

  it('treats a regular expression as a sentence in its own right', () => {
    const found = findRoleMismatches([
      usage({ pattern: /^an order named "(.*)" exists$/, used: 'outcome' }),
    ]);

    expect(found).toHaveLength(1);
  });
});

describe('describeMismatch', () => {
  it('names the keywords, not the internal roles', () => {
    const [phrase, gap] = describeMismatch({
      pattern: 'an order exists',
      declared: 'context',
      used: 'outcome',
      scenario: 'S',
      feature: 'f.feature',
      occurrences: 1,
    }, frenchTranslator);

    expect(phrase).toBe('« an order exists »');
    expect(gap).toBe('  déclarée avec Given, employée sous Then');
  });

  it('mentions the number of uses beyond the first', () => {
    const [phrase] = describeMismatch({
      pattern: 'an order exists',
      declared: 'context',
      used: 'outcome',
      scenario: 'S',
      feature: 'f.feature',
      occurrences: 7,
    }, frenchTranslator);

    expect(phrase).toContain('7 emplois');
  });
});
