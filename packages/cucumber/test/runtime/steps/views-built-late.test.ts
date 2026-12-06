import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { formatViewsBuiltLate } from '../../../src/runtime/steps/views-built-late';

const en = createTranslator(CATALOGS.en, 'en');

describe('the notice on views built once the run had started', () => {
  it('says nothing when every view was built as its module loaded', () => {
    expect(formatViewsBuiltLate([], en)).toBe('');
  });

  it('names them, with what the run did not do and where to build them', () => {
    expect(formatViewsBuiltLate([{ name: 'db:late' }], en)).toBe(
      '\n1 view was built once the run had started, so it was neither reset nor subscribed: build it when its module loads (db:late).',
    );
  });
});
