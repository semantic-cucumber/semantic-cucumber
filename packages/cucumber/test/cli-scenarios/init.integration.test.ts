import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { everythingPrinted, type ProcessOutcome } from './processes';
import { npmScript, typecheck } from './project-checks';
import { CUCUMBER_THROUGH_NODE, cucumberSuite, emptyProject } from './project-templates';
import { ScratchProject } from './scratch-project';
import { semanticCucumber } from './semantic-cucumber';

const SCENARIO_TIMEOUT_MS = 180_000;

interface Manifest {
  readonly scripts: Readonly<Record<string, string>>;
}

function scriptsOf(project: ScratchProject): Readonly<Record<string, string>> {
  return (JSON.parse(project.read('package.json')) as Manifest).scripts;
}

function loadsSemanticsBeforeSteps(command: string): boolean {
  const semantics = command.indexOf('semantics/');
  const steps = command.indexOf('steps/**');
  return semantics !== -1 && steps !== -1 && semantics < steps;
}

describe('init in a project without a suite, outside a terminal', () => {
  let project: ScratchProject;

  beforeAll(() => {
    project = ScratchProject.create('init-new', emptyProject());
  });
  afterAll(() => project.remove());

  it('refuses, points to generate, and writes nothing', async () => {
    const before = project.contents();

    const outcome = await semanticCucumber(project, 'init');

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('generate');
    expect(project.contents()).toEqual(before);
  });
});

describe('init hooks into a Cucumber suite that already runs', () => {
  let project: ScratchProject;
  let outcome: ProcessOutcome;

  beforeAll(async () => {
    project = ScratchProject.create('init-existing', cucumberSuite());
    outcome = await semanticCucumber(project, 'init', '--name', 'Shop');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('succeeds without asking anything', () => {
    expect(outcome.exitCode).toBe(0);
  });

  it('writes which project this is, under the name given and an id of its own', () => {
    expect(JSON.parse(project.read('semantic-cucumber.json')).project).toEqual({ id: expect.stringMatching(/^[a-z][a-z0-9]{11}$/), name: 'Shop' });
  });

  it("writes init.ts, reading the application's address from the suite's own variable", () => {
    expect(project.read('semantics/init.ts')).toMatch(/APP_BASE_URL \?\? 'http:\/\/localhost:3000'/);
  });

  it('writes semantic-cucumber.json naming the root of the suite', () => {
    const { root } = JSON.parse(project.read('semantic-cucumber.json')) as { root: string };

    expect(path.resolve(project.root, root)).toBe(project.root);
  });

  it('attaches the step files to the library, and nothing else changes in them', () => {
    const original = cucumberSuite()['steps/ordering.steps.ts'];

    expect(project.read('steps/ordering.steps.ts')).toBe(original?.replace("'@cucumber/cucumber'", "'@semantic-cucumber/cucumber'"));
  });

  it("loads semantics before the steps in the suite's own command", () => {
    expect(loadsSemanticsBeforeSteps(scriptsOf(project)['test'] ?? '')).toBe(true);
  });

  it('adds a script that plays only the scenarios tagged @semantic', () => {
    expect(scriptsOf(project)['test:integration:semantic']).toContain('--tags @semantic');
  });

  it("keeps the suite's own command running every scenario", async () => {
    const played = await npmScript(project, 'test');

    expect(played.stdout).toContain('1 scenario (1 passed)');
    expect(played.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);

  it('produces semantics that compile with the steps', async () => {
    const checked = await typecheck(project);

    expect(checked.stdout + checked.stderr).toBe('');
    expect(checked.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);

  it('refuses without a name, says how to give it, and writes nothing', async () => {
    const untouched = ScratchProject.create('init-unnamed', cucumberSuite());
    const before = untouched.contents();

    const unnamed = await semanticCucumber(untouched, 'init');

    expect(unnamed.exitCode).toBe(2);
    expect(everythingPrinted(unnamed)).toContain('--name');
    expect(untouched.contents()).toEqual(before);
    untouched.remove();
  }, SCENARIO_TIMEOUT_MS);

  it('writes nothing with --dry-run', async () => {
    const untouched = ScratchProject.create('init-dry-run', cucumberSuite());
    const before = untouched.contents();

    const dryRun = await semanticCucumber(untouched, 'init', '--name', 'Shop', '--dry-run');

    expect(dryRun.exitCode).toBe(0);
    expect(untouched.contents()).toEqual(before);
    untouched.remove();
  }, SCENARIO_TIMEOUT_MS);
});

describe('init hooks into a suite that runs Cucumber through node and its script', () => {
  let project: ScratchProject;
  let outcome: ProcessOutcome;

  beforeAll(async () => {
    project = ScratchProject.create('init-through-node', cucumberSuite(CUCUMBER_THROUGH_NODE));
    outcome = await semanticCucumber(project, 'init', '--name', 'Shop');
  }, SCENARIO_TIMEOUT_MS);
  afterAll(() => project.remove());

  it('recognises the command, and loads semantics before the steps in it', () => {
    expect(outcome.exitCode).toBe(0);
    expect(loadsSemanticsBeforeSteps(scriptsOf(project)['test'] ?? '')).toBe(true);
  });

  it("keeps the suite's own command running every scenario", async () => {
    const played = await npmScript(project, 'test');

    expect(played.stdout).toContain('1 scenario (1 passed)');
    expect(played.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);
});
