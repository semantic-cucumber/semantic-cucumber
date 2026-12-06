import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { everythingPrinted } from './processes';
import { cucumberSuite, emptyProject } from './project-templates';
import { ScratchProject } from './scratch-project';
import { semanticCucumber, settingsFileOf } from './semantic-cucumber';

const SCENARIO_TIMEOUT_MS = 120_000;

describe('the usage and what is refused', () => {
  let project: ScratchProject;

  beforeAll(() => {
    project = ScratchProject.create('commands', cucumberSuite());
  });
  afterAll(() => project.remove());

  it('lists the commands with --help, and touches nothing', async () => {
    const before = project.contents();

    const outcome = await semanticCucumber(project, '--help');

    expect(outcome.exitCode).toBe(0);
    expect(outcome.stdout).toMatch(/^ {2}init +creates a semantic-cucumber suite/m);
    expect(project.contents()).toEqual(before);
  });

  it('prints the help of the command --help follows, without starting what it names', async () => {
    const before = project.contents();

    const outcome = await semanticCucumber(project, 'run', '--help');

    expect(outcome.exitCode).toBe(0);
    expect(outcome.stdout).toMatch(/^semantic-cucumber run \[paths\] \[options\]$/m);
    expect(outcome.stdout).toContain('  --reuse-env ');
    expect(project.has('reports')).toBe(false);
    expect(project.contents()).toEqual(before);
  });

  it('refuses an option no command reads, with the closest known one', async () => {
    const outcome = await semanticCucumber(project, 'check', '--strcit');

    expect(outcome.exitCode).toBe(1);
    expect(everythingPrinted(outcome)).toContain('Unknown option: --strcit');
    expect(everythingPrinted(outcome)).toContain('Did you mean --strict?');
  });

  it('refuses a command it does not know, naming it', async () => {
    const outcome = await semanticCucumber(project, 'frobnicate');

    expect(outcome.exitCode).not.toBe(0);
    expect(everythingPrinted(outcome)).toContain('frobnicate');
  });
});

describe('config', () => {
  let project: ScratchProject;

  beforeAll(() => {
    project = ScratchProject.create('config', cucumberSuite());
  });
  afterAll(() => project.remove());

  it("writes a setting into the user's own settings file, shows it, then removes it", async () => {
    const written = await semanticCucumber(project, 'config', 'port', '4300');
    const settingsAfterWrite = JSON.parse(fs.readFileSync(settingsFileOf(project), 'utf8')) as Record<string, unknown>;
    const shown = await semanticCucumber(project, 'config');
    const unset = await semanticCucumber(project, 'config', 'port', '--unset');
    const settingsAfterUnset = JSON.parse(fs.readFileSync(settingsFileOf(project), 'utf8')) as Record<string, unknown>;

    expect([written.exitCode, shown.exitCode, unset.exitCode]).toEqual([0, 0, 0]);
    expect(settingsAfterWrite['port']).toBe(4300);
    expect(shown.stdout).toContain('4300');
    expect(settingsAfterUnset).not.toHaveProperty('port');
  });

  it('refuses a key it does not know, and names the ones it does', async () => {
    const outcome = await semanticCucumber(project, 'config', 'colour', 'blue');

    expect(outcome.exitCode).not.toBe(0);
    expect(everythingPrinted(outcome)).toContain('locale');
    expect(everythingPrinted(outcome)).toContain('port');
  });
});

describe('check', () => {
  let project: ScratchProject;

  beforeAll(async () => {
    project = ScratchProject.create('check', cucumberSuite());
    await semanticCucumber(project, 'init');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('passes on a suite just hooked up', async () => {
    const outcome = await semanticCucumber(project, 'check');

    expect(outcome.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);

  it('refuses a domain of semantics/ that features/ does not have, naming it', async () => {
    await semanticCucumber(project, 'generate', 'system', 'invoices', '--domain', 'billing');

    const outcome = await semanticCucumber(project, 'check');

    expect(outcome.exitCode).toBe(1);
    expect(everythingPrinted(outcome)).toContain('billing');
  }, SCENARIO_TIMEOUT_MS);
});

describe('the suite an analysis reads', () => {
  let project: ScratchProject;

  beforeAll(() => {
    const { 'features/.gitkeep': _rootFeatures, ...withoutRootFeatures } = emptyProject();
    project = ScratchProject.create('analysis-base', {
      ...withoutRootFeatures,
      'test/integration/features/orders/place-order.feature': 'Feature: Place an order\n  Scenario: a customer orders\n    Given a step\n',
      'test/classic/features/place-order.feature': 'Feature: Place an order, the former suite\n  Scenario: a customer orders\n    Given a step\n  Scenario: a visitor orders\n    Given a step\n',
    });
  });
  afterAll(() => project.remove());

  it('is the one run plays, test/integration, not the former suite beside it', async () => {
    const outcome = await semanticCucumber(project, 'check');

    expect(everythingPrinted(outcome)).toContain('Checked 1 .feature file');
  }, SCENARIO_TIMEOUT_MS);

  it('is the one the report line counts', async () => {
    const outcome = await semanticCucumber(project, 'report', '--analyse', '--out', 'reports/analysis.html');

    expect(everythingPrinted(outcome)).toContain('1 .feature file · 1 scenario');
  }, SCENARIO_TIMEOUT_MS);
});

