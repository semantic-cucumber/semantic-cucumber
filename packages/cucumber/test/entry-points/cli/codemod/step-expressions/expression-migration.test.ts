import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { planExpressionMigration, writeExpressionMigration } from '../../../../../src/entry-points/cli/codemod/step-expressions/expression-migration';
import { regexStepDefinitions } from '../../../../../src/entry-points/cli/codemod/step-expressions/step-definitions';
import { projectWith } from '../../generate/fixtures';

const STEPS = [
  "import { Given, Then } from '@cucumber/cucumber';",
  'Given(/^the warehouse "(.*)" ships the order "(.*)"$/, (warehouseId: string, orderId: string) => ship(warehouseId, orderId));',
  'Given(/^the accounts search reports (\\d+) orders and returns$/, async (totalCount: string, table: DataTable) => {});',
  "Then('the status is {int}', (status: number) => {});",
  'Then(/^the user (\\w+) logs in$/, () => {});',
  '',
].join('\n');

describe('regexStepDefinitions', () => {
  it('finds the steps written with a regex literal, with their line', () => {
    const found = regexStepDefinitions(STEPS);
    expect(found.map((step) => [step.line, step.pattern])).toEqual([
      [2, '^the warehouse "(.*)" ships the order "(.*)"$'],
      [3, '^the accounts search reports (\\d+) orders and returns$'],
      [5, '^the user (\\w+) logs in$'],
    ]);
  });

  it('finds a step whose call is typed', () => {
    expect(regexStepDefinitions('Given<MyWorld>(/^a basket$/, function () {});')[0]?.pattern).toBe('^a basket$');
  });

  it('does not close the regex on a / inside a character class', () => {
    expect(regexStepDefinitions('When(/^go to ([^/]+)$/, () => {});')[0]?.pattern).toBe('^go to ([^/]+)$');
  });
});

describe('planExpressionMigration', () => {
  it('plans each conversion without writing anything, and keeps what has none', () => {
    const root = projectWith({ 'test/steps/order.steps.ts': STEPS });

    const [file] = planExpressionMigration(root);

    expect(file?.file).toBe(path.join('test', 'steps', 'order.steps.ts'));
    expect(file?.steps.map((step) => (step.converted ? step.expression : step.reason))).toEqual([
      'the warehouse {string} ships the order {string}',
      'the accounts search reports {int} orders and returns',
      'construct',
    ]);
    expect(fs.readFileSync(path.join(root, 'test/steps/order.steps.ts'), 'utf8')).toBe(STEPS);
  });

  it('rewrites only the convertible regexes once written', () => {
    const root = projectWith({ 'test/steps/order.steps.ts': STEPS });

    writeExpressionMigration(root, planExpressionMigration(root));

    const written = fs.readFileSync(path.join(root, 'test/steps/order.steps.ts'), 'utf8');
    expect(written).toContain("Given('the warehouse {string} ships the order {string}', (warehouseId: string");
    expect(written).toContain("Given('the accounts search reports {int} orders and returns', async");
    expect(written).toContain('Then(/^the user (\\w+) logs in$/');
    expect(planExpressionMigration(root)[0]?.steps).toHaveLength(1);
  });
});
