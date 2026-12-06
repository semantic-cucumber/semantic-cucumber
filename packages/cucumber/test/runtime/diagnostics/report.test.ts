import { describe, expect, it } from 'vitest';
import { formatReport, shouldUseColour } from '../../../src/runtime/diagnostics/report';
import type { RoleMismatch } from '../../../src/runtime/diagnostics/role-mismatch';
import { CATALOGS, createTranslator } from '../../../src/i18n';

const fr = createTranslator(CATALOGS.fr, 'fr');

const mismatch = (over: Partial<RoleMismatch> = {}): RoleMismatch => ({
  pattern: 'an order exists',
  declared: 'context',
  used: 'outcome',
  scenario: 'Un scénario',
  feature: 'features/order.feature',
  occurrences: 1,
  ...over,
});

describe('formatReport', () => {
  // Silence is ambiguous: "nothing found" looks exactly like "never ran". Diagnostics run only when asked for, and
  // whoever asked deserves an answer.
  it('confirms it looked when it finds nothing', () => {
    const report = formatReport([], { colour: false, observed: 916, translate: fr });

    expect(report).toContain('916 steps observées');
    expect(report).toContain('aucune incohérence');
  });

  it('warns when it observed nothing at all', () => {
    const report = formatReport([], { colour: false, observed: 0, translate: fr });

    expect(report).toContain('aucun step observé');
    expect(report).toContain('importées depuis la façade');
  });

  it('announces the total, not the number of sentences', () => {
    const report = formatReport([mismatch({ occurrences: 3 }), mismatch({ pattern: 'autre' })], {
      colour: false,
      translate: fr,
    });

    expect(report).toContain('4 incohérences de rôle narratif');
  });

  it('uses the singular for one', () => {
    expect(formatReport([mismatch()], { colour: false, translate: fr })).toContain('1 incohérence de rôle');
  });

  it('emits no escape sequence without colour', () => {
    expect(formatReport([mismatch()], { colour: false, translate: fr })).not.toContain('\u001b');
  });

  it('colours when asked to', () => {
    expect(formatReport([mismatch()], { colour: true, translate: fr })).toContain('\u001b[33m');
  });

  it('explains what the mismatch means', () => {
    expect(formatReport([mismatch()], { colour: false, translate: fr })).toContain(
      'vérifie-t-il, ou rejoue-t-il sa',
    );
  });
});

describe('shouldUseColour', () => {
  it('honours NO_COLOR', () => {
    expect(shouldUseColour({ NO_COLOR: '1' }, true)).toBe(false);
  });

  it('honours FORCE_COLOR, even outside a terminal', () => {
    expect(shouldUseColour({ FORCE_COLOR: '1' }, false)).toBe(true);
  });

  it('stays plain outside a terminal, so a CI log is not littered with codes', () => {
    expect(shouldUseColour({}, false)).toBe(false);
  });

  it('colours in a terminal', () => {
    expect(shouldUseColour({}, true)).toBe(true);
  });
});
