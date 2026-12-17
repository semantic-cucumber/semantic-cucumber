import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { useCaseSheetShownOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet-view';
import { mutateInPlace } from '../../../../../tools/report-mutations/scenario-mutation';
import { staticModelOf } from '../../../../../tools/report-mutations/static-model';

const SCOPE_STEPS = `import { Given } from '@semantic-cucumber/cucumber';
import { ordersDb } from '../semantics/domains/ordering/views/orders.db';

Given.ActorHasAccessToScope('{customer} manages the orders of the north store', 'the north store', () => undefined);
Given.ResourceInScope('the order {orderId:resource} belongs to no store', 'no store').applyIn(ordersDb, () => undefined);
`;

describe('the scope of a scenario that gives the actor an access and places the resource', () => {
  it("labels the actor's access as an access and the resource's place as a resource on the sheet of the use case", () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-mixed-scope-'));
    try {
      fs.cpSync(path.resolve('apps/demo-shop/orders/test/integration'), copy, { recursive: true, filter: (source) => !source.includes('node_modules') });
      fs.writeFileSync(path.join(copy, 'steps/scope.steps.ts'), SCOPE_STEPS);
      const cancel = path.join(copy, 'features/ordering/cancel-order.feature');
      const { text } = mutateInPlace(
        fs.readFileSync(cancel, 'utf8'),
        'The customer cancels their order, its stock goes back to inventory',
        [
          { kind: 'adding', step: 'And Alice manages the orders of the north store' },
          { kind: 'adding', step: 'And the order "o-1" belongs to no store' },
        ],
        'mixed-scope',
      );
      fs.writeFileSync(cancel, text);

      const sheet = useCaseSheetShownOf(staticModelOf(copy, '@demo-shop/orders'), 'Cancel an order');

      expect(sheet?.contexts?.map((context) => context.scopes)).toContainEqual([
        { key: 'context.accessLimitedTo', params: { phrase: 'the north store' } },
        { key: 'context.resource', params: { phrase: 'no store' } },
      ]);
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });
});
