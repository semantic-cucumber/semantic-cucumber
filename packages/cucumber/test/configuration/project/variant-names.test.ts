import { describe, expect, it } from 'vitest';
import { parseVariantName, variantName } from '../../../src/configuration/project/variant-names';

describe('the name of a variant', () => {
  it('carries the played way after the scenario name', () => {
    expect(variantName('Open a task', 'the Tâches tab')).toBe('Open a task · via the Tâches tab');
  });

  it('parses back into scenario and way', () => {
    expect(parseVariantName('Open a task · via the Tâches tab')).toEqual({ scenario: 'Open a task', way: 'the Tâches tab' });
  });

  it('leaves an ordinary scenario without a way', () => {
    expect(parseVariantName('Open a task')).toEqual({ scenario: 'Open a task' });
  });
});
