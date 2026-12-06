import { describe, expect, it } from 'vitest';
import { composedFeature } from '../../../../src/entry-points/lsp/composer/composed-feature';

const FEATURE = `Feature: Orders

  Background:
    Given nothing special

  Scenario: First
    When a customer lists the orders

  @slow
  Scenario: Second
    When a merchandiser lists the orders
`;

const COMPOSED = '  Scenario: Composed\n    When a customer deletes the order "42"';

describe('the feature a scenario is composed for', () => {
  it('takes the composed scenario in place of the one it edits, the tags and blank line of the next one kept', () => {
    const feature = composedFeature(FEATURE, { uri: 'file:///f.feature', line: 6, text: COMPOSED });

    expect(feature.text).toBe(FEATURE.replace('  Scenario: First\n    When a customer lists the orders', COMPOSED));
    expect(feature.start).toBe(5);
  });

  it('adds a new scenario at its end, after a blank line', () => {
    const feature = composedFeature(FEATURE, { uri: 'file:///f.feature', text: COMPOSED });

    expect(feature.text).toBe(`${FEATURE}\n${COMPOSED}\n`);
    expect(feature.start).toBe(12);
  });

  it('adds it as well when the line given is in no scenario', () => {
    expect(composedFeature(FEATURE, { uri: 'file:///f.feature', line: 3, text: COMPOSED }).text).toBe(`${FEATURE}\n${COMPOSED}\n`);
  });

  it('keeps the feature as the editor holds it, to write the scenario into', () => {
    expect(composedFeature(FEATURE, { uri: 'file:///f.feature', text: COMPOSED }).written).toBe(FEATURE);
  });
});
