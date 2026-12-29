import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

const FILES = {
  'features/quotes/request.feature': 'Feature: Quotes\n\n  Scenario: Request a quote\n    Then the quote is kept\n',
  'semantics/systems/quotes-cache.ts': `import { derived, cacheKeys, Systems } from '@semantic-cucumber/system';
class QuotesCache extends Systems.Cache.with({ name: 'cache:quotes', keys: { quotes: cacheKeys<string>('quote:*') } }) {}
export const quotesCache = QuotesCache.create();
export const keptAmounts = derived(quotesCache.keys.quotes.created, 'kept amounts', (kept) => kept);
`,
  'steps/quotes.steps.ts': `import { Then } from '@semantic-cucumber/cucumber';
import { keptAmounts } from '../semantics/systems/quotes-cache';

Then.Fact('the quote is kept').changedIn(keptAmounts, (amounts) => amounts.should.not.beEmpty());
`,
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-derived-slices-'));
  for (const [relative, content] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a fact verified on a constant derived from a cache slice', () => {
  it('counts the change of that slice among the outputs of the scenario', () => {
    const [model] = check({ root }).models;

    expect(model?.stateChanges).toEqual([expect.objectContaining({ system: 'cache:quotes', key: 'cache:quotes.quotes.created' })]);
  });
});
