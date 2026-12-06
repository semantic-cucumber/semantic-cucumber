import { describe, expect, it } from 'vitest';
import { StepCatalogue } from '../../../src/runtime/steps/step-catalogue';

describe('StepCatalogue', () => {
  it('returns the roles an expression was registered under', () => {
    const catalogue = new StepCatalogue();
    catalogue.record({ pattern: '{word} is completed', role: 'context' });
    catalogue.record({ pattern: '{word} is completed', role: 'outcome' });

    expect(catalogue.rolesOf('{word} is completed')).toEqual(['context', 'outcome']);
  });

  it('does not mix up two different expressions', () => {
    const catalogue = new StepCatalogue();
    catalogue.record({ pattern: '{word} is completed', role: 'context' });

    expect(catalogue.rolesOf('{word} is open')).toEqual([]);
  });

  it('recognizes two regular expressions with the same source', () => {
    const catalogue = new StepCatalogue();
    catalogue.record({ pattern: /^(.*) is completed$/, role: 'outcome' });

    expect(catalogue.rolesOf(/^(.*) is completed$/)).toEqual(['outcome']);
  });

  it('does not mix up a string and a regular expression with the same text', () => {
    const catalogue = new StepCatalogue();
    catalogue.record({ pattern: 'is completed', role: 'context' });

    expect(catalogue.rolesOf(/is completed/)).toEqual([]);
  });

  it('exposes the entries without letting its internal state be modified', () => {
    const catalogue = new StepCatalogue();
    catalogue.record({ pattern: 'a step', role: 'action' });

    const entries = catalogue.entries() as { pattern: string; role: string }[];
    entries.push({ pattern: 'intrus', role: 'action' });

    expect(catalogue.entries()).toHaveLength(1);
  });

  it('resets', () => {
    const catalogue = new StepCatalogue();
    catalogue.record({ pattern: 'a step', role: 'action' });
    catalogue.clear();

    expect(catalogue.entries()).toEqual([]);
  });
});
