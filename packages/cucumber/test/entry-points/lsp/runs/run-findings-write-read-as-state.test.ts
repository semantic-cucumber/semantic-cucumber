import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { scenarioFindings } from '../../../../src/entry-points/lsp/runs/run-findings';
import { verbChangeActions } from '../../../../src/entry-points/lsp/runs/verb-change-action';
import type { FoundRun } from '../../../../src/entry-points/lsp/runs/run-models';
import { fixtureProject } from '../fixture-project';

const { root, project } = fixtureProject(
  [
    {
      path: 'semantics/storage.ts',
      text: `
        import { Systems, storageKey } from '@semantic-cucumber/system';
        export const shopStorage = Systems.BrowserStorage.create({ name: 'storage:shop', area: 'localStorage', keys: { cart: storageKey('cart'), savedForLater: storageKey('later') } });
        export const ordersDb = Systems.SqlDatabase.create({ name: 'db:orders', tables: { orderLines: 'order_lines' } });
      `,
    },
    {
      path: 'steps/cart.steps.ts',
      text: [
        "import { Then } from '@semantic-cucumber/cucumber';",
        "import { ordersDb, shopStorage } from '../semantics/storage';",
        "Then.Fact('the browser keeps {quantity:int} lamp in the cart').holdsIn(shopStorage.keys.cart, (lines) => lines);",
        "Then.Fact('the browser keeps the lamp for later').holdsIn(shopStorage.keys.savedForLater, (lines) => lines);",
        "Then.Fact('the order holds a line').holdsIn(ordersDb.tables.orderLines, (lines) => lines);",
        '',
      ].join('\n'),
    },
  ],
  [
    {
      path: 'features/cart.feature',
      text: 'Feature: Cart\n\n  Scenario: A lamp added is kept\n    Then the browser keeps 1 lamp in the cart\n    And the browser keeps the lamp for later\n    And the order holds a line\n',
    },
  ],
);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const translate = createTranslator(CATALOGS.en, 'en');
const steps = project.stepsOf(path.join(root, 'features/cart.feature'));
const onScenario = { start: { line: 2, character: 2 }, end: { line: 2, character: 30 } };
const runThatLeft = (system: string, change: object): FoundRun =>
  ({ scenario: { key: 'k', feature: 'features/cart.feature', line: 3 }, execution: { status: 'passed', silentEffects: [{ system, systemKey: system, change, samples: [] }] }, model: {} as never, ranAt: 0 }) as FoundRun;

describe('a write of the When the last run saw, that a Then only reads as it stands', () => {
  it('is said on that Then, with the verb that checks the write', () => {
    const [finding, ...others] = scenarioFindings(project, runThatLeft('storage:shop.cart', { kind: 'keptNow', count: 1 }), steps, onScenario, translate);

    expect(others).toEqual([]);
    expect(finding).toMatchObject({
      kind: 'writeReadAsState',
      range: { start: { line: 3 } },
      severity: 3,
      message: 'The last run saw the When write storage:shop.cart, which this step only reads as it stands: write .changedIn(…) for the scenario to check that write.',
    });
  });

  it('carries what changes the verb in the definition, for a key the browser keeps: its callback reads the same value', () => {
    const [finding] = scenarioFindings(project, runThatLeft('storage:shop.cart', { kind: 'keptNow', count: 1 }), steps, onScenario, translate);

    expect(finding).toMatchObject({
      code: 'writeReadAsState',
      data: { uri: pathToFileURL(path.join(root, 'steps/cart.steps.ts')).href, check: { phrase: 'the browser keeps {quantity:int} lamp in the cart', verb: 'holdsIn', observes: 'shopStorage.keys.cart' }, verb: 'changedIn' },
    });
  });

  it('leads to a quick fix that changes that verb in the file of the definition, and no other', () => {
    const definitions = fs.readFileSync(path.join(root, 'steps/cart.steps.ts'), 'utf8');
    const [finding] = scenarioFindings(project, runThatLeft('storage:shop.cart', { kind: 'keptNow', count: 1 }), steps, onScenario, translate);

    const [action] = verbChangeActions([finding!], () => definitions, translate);

    expect(Object.values(action!.edit.changes)[0]![0]!.newText).toBe(definitions.replace("in the cart').holdsIn(", "in the cart').changedIn("));
  });

  // The callback of a .holdsIn on a table reads the table, the one of a .createdIn the rows created: the verb alone cannot change.
  it('carries no change of verb for a table, whose callback would have to be written anew', () => {
    const [finding] = scenarioFindings(project, runThatLeft('db:orders.orderLines', { kind: 'countChange', delta: 1 }), steps, onScenario, translate);

    expect(finding).toMatchObject({ kind: 'writeReadAsState', range: { start: { line: 5 } } });
    expect(finding?.message).toContain('write .createdIn(…)');
    expect(finding?.data).toBeUndefined();
  });

  it('stays on the scenario when no Then reads what was written', () => {
    const [finding] = scenarioFindings(project, runThatLeft('storage:shop.recentlyViewed', { kind: 'keptNow', count: 1 }), steps, onScenario, translate);

    expect(finding).toMatchObject({ kind: 'silentEffect', range: onScenario });
  });
});
