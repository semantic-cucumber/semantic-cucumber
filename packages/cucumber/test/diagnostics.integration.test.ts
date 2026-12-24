import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { packageBin } from './fixtures/package-bin';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.join(here, '.diagnostics');

const FEATURE = `Feature: Order

  Scenario: Un scénario correct
    Given an order named "A-1" exists
    When the user deletes the order "A-1"
    Then the order "A-1" is gone

  Scenario: Un scénario qui rejoue sa précondition
    Given an order named "A-2" exists
    When the user deletes the order "A-2"
    Then an order named "A-2" exists

  Scenario: Une expression régulière employée sous le mauvais mot-clé
    Given an order named "A-3" exists
    Then the order "A-3" is registered
`;

const steps = (enabled: boolean) => `import { Given, When, Then${enabled ? ', enableDiagnostics' : ''} } from '../../../src/index';
${enabled ? 'enableDiagnostics();' : ''}

const orders = new Set<string>();

Given('an order named {string} exists', (name: string) => { orders.add(name); });
When('the user deletes the order {string}', (name: string) => { orders.delete(name); });
Then('the order {string} is gone', (name: string) => {
  if (orders.has(name)) throw new Error('encore là');
});

// A regular expression, as most suites written before Cucumber Expressions use.
Given(/^the order "(.*)" is registered$/, (_name: string) => {});
`;

async function execute(enabled: boolean, ...paths: string[]): Promise<string> {
  fs.writeFileSync(path.join(project, 'features', 'steps.ts'), steps(enabled));

  const { stdout } = await run(...packageBin('@cucumber/cucumber', 'cucumber-js', ['--config', 'test/.diagnostics/cucumber.json', ...paths]), {
    cwd: path.resolve(here, '..'),
    env: { ...process.env, NODE_OPTIONS: '--import tsx', NO_COLOR: '1' },
  });

  return stdout;
}

/**
 * Not firing without activation matters as much as firing: it keeps the promise of step 0, changing the import changes
 * nothing.
 */
describe('narrative role diagnostic, in a real Cucumber run', () => {
  let withoutEnabling = '';
  let withEnabling = '';
  let enabledOnTheCorrectScenario = '';

  beforeAll(async () => {
    fs.rmSync(project, { recursive: true, force: true });
    fs.mkdirSync(path.join(project, 'features'), { recursive: true });
    fs.writeFileSync(path.join(project, 'features', 'order.feature'), FEATURE);
    fs.writeFileSync(
      path.join(project, 'cucumber.json'),
      JSON.stringify({
        default: {
          paths: ['test/.diagnostics/features/**/*.feature'],
          import: ['test/.diagnostics/features/steps.ts'],
        },
      }),
    );

    withoutEnabling = await execute(false);
    withEnabling = await execute(true);
    // The first scenario of the feature, line 3: its three steps each in their role.
    enabledOnTheCorrectScenario = await execute(true, 'test/.diagnostics/features/order.feature:3');
  }, 120_000);

  afterAll(() => {
    fs.rmSync(project, { recursive: true, force: true });
  });

  it('says nothing as long as the diagnostics are not enabled', () => {
    expect(withoutEnabling).not.toContain('semantic-cucumber');
    expect(withoutEnabling).toContain('3 scenarios (3 passed)');
  });

  // Enabling the diagnostics adds a block, and from Cucumber 13 on the count of the hook that writes it.
  it('leaves the scenarios and the steps of the Cucumber summary unchanged', () => {
    const summaryLines = (output: string) =>
      output.split('\n').filter((line) => /\d+ (scenarios?|steps?) \(/.test(line));

    expect(summaryLines(withoutEnabling)).toHaveLength(2);
    expect(summaryLines(withEnabling)).toEqual(summaryLines(withoutEnabling));
  });

  it('confirms it looked, even when it found nothing', () => {
    expect(enabledOnTheCorrectScenario).toContain('1 scenario (1 passed)');
    expect(enabledOnTheCorrectScenario).toContain('semantic-cucumber — 3 steps observed, no narrative role mismatch.');
  });

  it('reports the context used as an outcome', () => {
    expect(withEnabling).toContain('2 narrative role mismatches');
    expect(withEnabling).toContain('an order named {string} exists');
    expect(withEnabling).toContain('declared with Given, used under Then');
    expect(withEnabling).toContain('Un scénario qui rejoue sa précondition');
  });

  it('treats a regular expression as a sentence in its own right', () => {
    expect(withEnabling).toContain('the order "(.*)" is registered');
  });

  it('leaves the run outcome unchanged', () => {
    expect(withEnabling).toContain('3 scenarios (3 passed)');
    expect(withEnabling).toContain('8 steps (8 passed)');
  });

  // A warning drowned among two hundred scenarios would never be read.
  it('shows the block right before the statistics', () => {
    const block = withEnabling.indexOf('narrative role mismatches');
    expect(block).toBeGreaterThan(-1);
    expect(block).toBeLessThan(withEnabling.indexOf('3 scenarios'));
  });
});
