import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describeChange } from '../../../../src/entry-points/lsp/views/change-said';

const translate = createTranslator(CATALOGS.en, 'en');

describe('what changed on a system, as the editor says it', () => {
  it('counts entries, and signs a net count', () => {
    expect([describeChange({ kind: 'entries', count: 2 }, translate), describeChange({ kind: 'countChange', delta: -1 }, translate)]).toEqual(['2 entries', '−1 entry']);
  });

  it('says what a storage read at present keeps now, or that it keeps nothing any more', () => {
    expect([
      describeChange({ kind: 'keptNow', count: 0 }, translate),
      describeChange({ kind: 'keptNow' }, translate),
      describeChange({ kind: 'noLongerKept' }, translate),
    ]).toEqual(['now keeps 0 entries', 'now keeps a value', 'no longer kept']);
  });
});
