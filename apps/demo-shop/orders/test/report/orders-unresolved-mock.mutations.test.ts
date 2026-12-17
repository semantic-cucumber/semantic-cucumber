import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { check } from '../../../../../packages/cucumber/src/model/check';
import { buildReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';

const MOCKED_THROUGH_THE_OPERATION =
  "Given.Fact('inventory cannot release the stock').applyIn(inventory.releaseStock, (releaseStock) => releaseStock.unavailable());";
const MOCKED_THROUGH_A_LOCAL_VARIABLE =
  "Given.Fact('inventory cannot release the stock').applyIn(inventory.releaseStock, () => { const lookup = inventory.releaseStock; lookup.unavailable(); });";

describe('a mock a semantic step sets through a local variable', () => {
  it('is named by check, and the report shows no system named after the variable', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-unresolved-mock-'));
    try {
      fs.cpSync(path.resolve('apps/demo-shop/orders/test/integration'), copy, { recursive: true, filter: (source) => !source.includes('node_modules') });
      const steps = path.join(copy, 'steps/ordering.steps.ts');
      const source = fs.readFileSync(steps, 'utf8');
      expect(source).toContain(MOCKED_THROUGH_THE_OPERATION);
      fs.writeFileSync(steps, source.replace(MOCKED_THROUGH_THE_OPERATION, MOCKED_THROUGH_A_LOCAL_VARIABLE));

      const result = check({ root: copy });
      const cancel = buildReportModel(result, { project: '@demo-shop/orders' }).actions.find((action) => action.name === 'Cancel an order');
      if (cancel === undefined) throw new Error('the use case « Cancel an order » is missing from the model');

      expect(result.unresolvedMocks).toEqual([{ file: 'steps/ordering.steps.ts', line: 62, expression: 'lookup' }]);
      expect(cancel.dependencies.map((dependency) => dependency.system)).not.toContain('lookup');
      expect(cancel.dependencies.map((dependency) => dependency.system)).toContain('inventory:reservations');
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });
});
