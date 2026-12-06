import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { outsideRunNotice } from '../../../src/report/generation/outside-run-notice';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');

describe('the end of a run its command plays without semantic-cucumber run', () => {
  it('recommends semantic-cucumber run first, then says each thing the run did not do, one a line', () => {
    expect(outsideRunNotice(['report', 'ways', 'environment', 'variables', 'stack'], en)).toBe(
      [
        'Launch semantic-cucumber run instead. Played by cucumber-js alone, this run:',
        '  · wrote no report, no model and nothing in the history',
        '  · played none of the ways of doing declared by .via',
        '  · neither raised nor took down the declared test environment',
        '  · set none of the variables semantic-cucumber.json declares',
        '  · applied no default stack',
      ].join('\n'),
    );
  });

  it('says it in the reader’s language', () => {
    expect(outsideRunNotice(['report', 'ways'], fr)).toBe(
      [
        'Lancez plutôt semantic-cucumber run. Joué par cucumber-js seul, ce run :',
        "  · n'a écrit ni rapport, ni modèle, ni point d'historique",
        "  · n'a joué aucune des façons de faire déclarées par .via",
      ].join('\n'),
    );
  });

  it('says nothing when the run missed nothing', () => {
    expect(outsideRunNotice([], en)).toBe('');
  });
});
