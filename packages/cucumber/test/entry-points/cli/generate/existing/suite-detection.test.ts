import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectExistingSuite } from '../../../../../src/entry-points/cli/generate/existing/suite-detection';
import { projectWith } from '../fixtures';

describe('detecting an existing suite', () => {
  it('finds the folder of the steps whose call carries types', () => {
    const root = projectWith({
      'package.json': '{}',
      'tests/steps/orders.steps.ts': "Given<OrdersWorld>('an order', () => {});\n",
      'tests/support/world.ts': 'export interface OrdersWorld {}\n',
    });

    expect(detectExistingSuite(root, path.join(root, 'tests')).stepsDir).toBe('steps');
  });
});
