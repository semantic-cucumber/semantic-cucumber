import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { packageBin } from './fixtures/package-bin';

const play = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const MODULES = path.resolve(here, '../../../node_modules');
// The lib's own command, as its dist ships it: its package exports no package.json to find its bin by.
const semanticCucumber = (...args: string[]): [string, string[]] => [process.execPath, [path.resolve(here, '../bin/semantic-cucumber.js'), ...args]];

// A step with two ways of doing: only `semantic-cucumber run` plays the second one, each scenario played once per way.
const FILES: Readonly<Record<string, string>> = {
  'package.json': JSON.stringify({ name: 'cart', private: true, type: 'module' }),
  'semantics/init.ts': `import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
initSemantics({ actors: { customer: Actors.Anonymous } });
`,
  'steps/cart.steps.ts': `import { Then } from '@cucumber/cucumber';
import { When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('the {actor} opens the cart', 'by its address', () => {}).via('by the menu', () => {});
When.ActorPerforms('the {actor} reads the catalog', () => {});
Then('nothing is checked', () => {});
`,
  'features/cart/cart.feature': `Feature: Cart

  Scenario: The customer opens an empty cart
    When the customer opens the cart
    Then nothing is checked

  @catalog
  Scenario: The customer reads the catalog
    When the customer reads the catalog
    Then nothing is checked
`,
};

const LINE = 'way of doing declared by .via was never played, as only semantic-cucumber run plays the ways.';

function project(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ways-outside-run-'));
  for (const [file, source] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), source);
  }
  fs.symlinkSync(MODULES, path.join(root, 'node_modules'));
  return root;
}

const environment = { ...process.env, NO_COLOR: '1', SEMANTIC_CUCUMBER_LOCALE: 'en', SEMANTIC_CUCUMBER_NO_REGISTRY: '1' };

async function printedBy(command: [string, string[]], cwd: string, more: Readonly<Record<string, string>> = {}): Promise<string> {
  const { stdout, stderr } = await play(...command, { cwd, env: { ...environment, ...more } });
  return `${stdout}\n${stderr}`;
}

describe('a suite declaring ways of doing, played by Cucumber with the report', () => {
  let printed = '';

  beforeAll(async () => {
    const root = project();
    const options = JSON.stringify({ root: '.', run: 'reports/semantic-exec.json', out: 'reports/semantic-report.html' });
    const cucumber = packageBin('@cucumber/cucumber', 'cucumber-js', [
      'features',
      '--import',
      'semantics/**/*.ts',
      '--import',
      'steps/**/*.ts',
      '--format',
      '@semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream',
      '--format-options',
      options,
    ]);
    printed = await printedBy(cucumber, root, { NODE_OPTIONS: '--import tsx' });
  }, 120_000);

  it('says at the end of the run that the other way was never played, and that only semantic-cucumber run plays it', () => {
    expect(printed).toContain(`1 ${LINE}`);
  });
});

describe('a suite declaring ways of doing, played by semantic-cucumber run', () => {
  it('says nothing of ways left unplayed: it played them', async () => {
    const printed = await printedBy(semanticCucumber('run'), project());

    expect(printed).toContain('3 scenarios (3 passed)');
    expect(printed).not.toContain(LINE);
  }, 120_000);

  it('says nothing either when its tags set aside every scenario of the step: that is the reader choosing, not the command', async () => {
    const printed = await printedBy(semanticCucumber('run', '--tags', '@catalog'), project());

    expect(printed).toContain('1 scenario (1 passed)');
    expect(printed).not.toContain(LINE);
  }, 120_000);
});
