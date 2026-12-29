import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { systemsInputOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/systems/system-view';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

const shop = reportMutations('examples/technical-bench/declaration-forms/commonjs');

beforeAll(() => shop.play(), 10 * 60_000);
afterAll(() => shop.cleanUp());

describe('a system checked by a CommonJS suite', () => {
  it('has one card under its declared name, and nothing else has one', () => {
    expect(systemsInputOf(shop.report).entries.map((entry) => entry.name).sort()).toEqual(['courier', 'db:shelf']);
  });

  it('keeps the kind of an operation of an external API', () => {
    const operations = shop.report.apis.flatMap((api) => api.endpoints.map(({ key, kind }) => ({ key, kind })));

    expect(operations).toEqual([{ key: 'courier:askPickup', kind: 'query' }]);
  });
});
