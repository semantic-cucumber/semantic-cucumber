import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { main } from '../src/entry-points/cli/main';
import { applyMigration } from '../src/entry-points/cli/codemod/migration';
import { packageBin } from './fixtures/package-bin';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Scenarios, steps and statuses are compared, not just "the suite passes": a suite also passes with skipped steps
 * (059: `detach` only undoes `attach`).
 *
 * The project lives under the repo, not the system temp folder, so Node resolution reaches the workspace node_modules.
 */
const project = path.join(here, '.reversibility');

interface StepResult {
  readonly text: string;
  readonly status: string;
}

interface ScenarioResult {
  readonly name: string;
  readonly steps: readonly StepResult[];
}

const STEPS_SOURCE = `import { Given, Then, When } from '@cucumber/cucumber';

const orders = new Set<string>();

Given('an order named {string} exists', (name: string) => {
  orders.add(name);
});

When('the user deletes the order {string}', (name: string) => {
  orders.delete(name);
});

Then('the order {string} is no longer displayed', (name: string) => {
  if (orders.has(name)) throw new Error(\`The order « \${name} » is still there.\`);
});
`;

// Enriched after attach: `detach` has no Cucumber form to bring it back to.
const ENRICHED_STEPS = STEPS_SOURCE
  .replace("from '@cucumber/cucumber'", "from '@semantic-cucumber/cucumber'")
  .replace('Then(', 'Then.Result(');

const FEATURE_SOURCE = `Feature: Order management

  Scenario: Delete an order
    Given an order named "O-1" exists
    When the user deletes the order "O-1"
    Then the order "O-1" is no longer displayed
`;

const MANIFEST_SOURCE = `{
  "name": "projet-cucumber-ordinaire",
  "private": true,
  "type": "module",
  "devDependencies": {
    "@cucumber/cucumber": "^11.0.0"
  }
}
`;

function write(relative: string, content: string): void {
  const full = path.join(project, relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

const read = (relative: string) => fs.readFileSync(path.join(project, relative), 'utf8');

/** Stripped of what varies from one run to the next. */
async function execute(): Promise<ScenarioResult[]> {
  const reportPath = path.join(project, 'report.json');
  fs.rmSync(reportPath, { force: true });

  await run(...packageBin('@cucumber/cucumber', 'cucumber-js', ['--format', `json:${reportPath}`]), {
    cwd: project,
    env: { ...process.env, NODE_OPTIONS: '--import tsx' },
  });

  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8')) as {
    elements: { name: string; steps: { name: string; result: { status: string } }[] }[];
  }[];

  return report.flatMap((feature) =>
    feature.elements.map((scenario) => ({
      name: scenario.name,
      steps: scenario.steps.map((step) => ({ text: step.name, status: step.result.status })),
    })),
  );
}

describe('enrich, never capture', () => {
  let before: ScenarioResult[];
  let afterAttach: ScenarioResult[];
  let afterDetach: ScenarioResult[];
  let stepsAfterAttach: string;
  let manifestAfterAttach: string;
  let refusal: { code: number | Promise<number>; errors: string[]; steps: string; manifest: string };

  beforeAll(async () => {
    fs.rmSync(project, { recursive: true, force: true });
    write('package.json', MANIFEST_SOURCE);
    write('features/order.feature', FEATURE_SOURCE);
    write('features/steps.ts', STEPS_SOURCE);
    write(
      'cucumber.json',
      JSON.stringify({ default: { paths: ['features/**/*.feature'], import: ['features/steps.ts'] } }, null, 2),
    );

    before = await execute();

    applyMigration('attach', { root: project, version: '*' });
    stepsAfterAttach = read('features/steps.ts');
    manifestAfterAttach = read('package.json');
    afterAttach = await execute();

    write('features/steps.ts', ENRICHED_STEPS);
    const errors: string[] = [];
    const code = main(['detach', '--root', project], { out: () => undefined, err: (line) => errors.push(line) });
    refusal = { code, errors, steps: read('features/steps.ts'), manifest: read('package.json') };

    write('features/steps.ts', stepsAfterAttach);
    expect(await main(['detach', '--root', project], { out: () => undefined, err: (line) => errors.push(line) })).toBe(0);
    afterDetach = await execute();
    await run(...packageBin('typescript', 'tsc', ['--noEmit', '--ignoreConfig', '--strict', '--module', 'esnext', '--moduleResolution', 'bundler', '--target', 'es2022', '--skipLibCheck', '--types', 'node', 'features/steps.ts']), { cwd: project });
  }, 120_000);

  afterAll(() => {
    fs.rmSync(project, { recursive: true, force: true });
  });

  it('really runs the scenario at the start', () => {
    expect(before).toEqual([
      {
        name: 'Delete an order',
        steps: [
          { text: 'an order named "O-1" exists', status: 'passed' },
          { text: 'the user deletes the order "O-1"', status: 'passed' },
          { text: 'the order "O-1" is no longer displayed', status: 'passed' },
        ],
      },
    ]);
  });

  // Without this guard, a rewrite failing silently would yield three identical reports and pass the rest for the
  // wrong reasons.
  it('attach really rewrites the imports and the dependency', () => {
    expect(stepsAfterAttach).toContain("from '@semantic-cucumber/cucumber'");
    expect(stepsAfterAttach).not.toContain('@cucumber/cucumber');
    expect(JSON.parse(manifestAfterAttach).devDependencies).toHaveProperty(
      '@semantic-cucumber/cucumber',
    );
  });

  it('attach changes nothing in the behavior', () => {
    expect(afterAttach).toEqual(before);
  });

  it('detach changes nothing in the behavior', () => {
    expect(afterDetach).toEqual(before);
  });

  it('leaves no residual import', () => {
    expect(read('features/steps.ts')).not.toContain('@semantic-cucumber');
  });

  it('restores the original files byte for byte, and they compile (tsc in beforeAll)', () => {
    expect(read('features/steps.ts')).toBe(STEPS_SOURCE);
  });

  it('refuses an enriched suite, names the construction and writes nothing', () => {
    expect(refusal.code).toBe(1);
    expect(refusal.errors.join('\n')).toContain('features/steps.ts:13  Then.Result — a semantic operation');
    expect(refusal.steps).toBe(ENRICHED_STEPS);
    expect(refusal.manifest).toBe(manifestAfterAttach);
  });

  it('leaves no residual dependency', () => {
    expect(read('package.json')).toBe(MANIFEST_SOURCE);
  });
});
