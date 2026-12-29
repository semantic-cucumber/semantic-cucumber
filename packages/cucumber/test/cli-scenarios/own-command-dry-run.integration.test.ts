import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registryFile } from '../../src/configuration/user/registry-location';
import { packageBin } from '../fixtures/package-bin';
import { runProcess, type ProcessOutcome } from './processes';
import { cucumberSuite } from './project-templates';
import { SCENARIO_TIMEOUT_MS } from './run-environment-project';
import { ScratchProject } from './scratch-project';
import { isolatedEnvironment } from './semantic-cucumber';

const FORMATTER_OPTIONS = JSON.stringify({ out: 'reports/semantic-report.html', run: 'reports/semantic-exec.json' });

/** The project's own Cucumber command, with the library's formatter, as a team writes it in its script. */
function ownCucumber(project: ScratchProject, more: readonly string[] = [], formatterOptions: string = FORMATTER_OPTIONS): Promise<ProcessOutcome> {
  const [command, args] = packageBin('@cucumber/cucumber', 'cucumber-js', [
    'features', '--import', 'steps/**/*.ts', '--format', '@semantic-cucumber/cucumber/execution-report', '--format-options', formatterOptions, ...more,
  ]);
  return runProcess(command, args, { cwd: project.root, env: { ...isolatedEnvironment(project), NODE_OPTIONS: '--import tsx', SEMANTIC_CUCUMBER_NO_REGISTRY: '' }, timeoutMs: SCENARIO_TIMEOUT_MS });
}

/** Every file below a folder, by its path, with its content. */
function filesBelow(folder: string): Record<string, string> {
  if (!fs.existsSync(folder)) return {};
  return Object.fromEntries(
    fs.readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
      .sort()
      .map((file) => [path.relative(folder, file), fs.readFileSync(file, 'utf8')]),
  );
}

describe('cucumber-js on a project whose configuration holds a misspelt key', () => {
  it(
    'says it once',
    async () => {
      const project = ScratchProject.create('own-misspelt', { ...cucumberSuite(), 'semantic-cucumber.json': JSON.stringify({ sequenceTrce: 'trace.ndjson' }) });
      try {
        const { exitCode, stderr } = await ownCucumber(project);

        expect(exitCode).toBe(0);
        expect(stderr.match(/sequenceTrce is not read/g)).toHaveLength(1);
      } finally {
        project.remove();
      }
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('cucumber-js told by the formatter to keep no model', () => {
  it(
    'writes the page and the run file, and no model',
    async () => {
      const project = ScratchProject.create('own-no-model', cucumberSuite());
      try {
        const { exitCode, stderr } = await ownCucumber(project, [], JSON.stringify({ ...(JSON.parse(FORMATTER_OPTIONS) as object), model: false }));

        expect(exitCode).toBe(0);
        expect(stderr).not.toContain('is not read');
        expect(Object.keys(filesBelow(path.join(project.root, 'reports'))).sort()).toEqual(['semantic-exec.json', 'semantic-report.html']);
      } finally {
        project.remove();
      }
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe("cucumber-js with report options the formatter does not read as written", () => {
  it.each([
    ['refuses one of the wrong type', { open: 'yes' }, 'open must be a boolean (true or false), and it is a string.'],
    ['names the one a misspelt option meant', { ruot: 'test' }, 'ruot is not read. Did you mean root?'],
  ])(
    '%s',
    async (_, options, said) => {
      const project = ScratchProject.create('own-options', cucumberSuite());
      try {
        const { exitCode, stderr } = await ownCucumber(project, [], JSON.stringify({ out: 'reports/semantic-report.html', ...options }));

        expect(stderr).toContain(said);
        expect(exitCode === 0).toBe(!('open' in options));
      } finally {
        project.remove();
      }
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe("cucumber-js --dry-run, the library's formatter in its command", () => {
  let project: ScratchProject;
  let machine: string;
  let afterTheRun: { reports: Record<string, string>; machine: Record<string, string> };
  let dryRun: ProcessOutcome;

  beforeAll(async () => {
    project = ScratchProject.create('own-dry-run', cucumberSuite());
    machine = path.dirname(registryFile({ platform: process.platform, env: {}, home: project.home }));
    const played = await ownCucumber(project);
    expect(played.exitCode).toBe(0);
    afterTheRun = { reports: filesBelow(path.join(project.root, 'reports')), machine: filesBelow(machine) };
    dryRun = await ownCucumber(project, ['--dry-run']);
  }, SCENARIO_TIMEOUT_MS * 2);

  afterAll(() => project.remove());

  it('has a run to protect: its report, its model, its point in the history', () => {
    expect(Object.keys(afterTheRun.reports)).toEqual(expect.arrayContaining(['semantic-exec.json', 'semantic-report.html']));
    expect(Object.keys(afterTheRun.machine).some((file) => file.includes(path.join('history', '')))).toBe(true);
  });

  it('leaves the report, the run file and the model of the last run as they were', () => {
    expect(filesBelow(path.join(project.root, 'reports'))).toEqual(afterTheRun.reports);
  });

  it('adds no point to the history, and leaves the last run kept and the registry as they were', () => {
    expect(filesBelow(machine)).toEqual(afterTheRun.machine);
  });

  it('says nothing was played, and what stays', () => {
    expect(dryRun.exitCode).toBe(0);
    expect(dryRun.stderr).toContain('No step was executed, as under --dry-run: the report, the model and the history stay those of the last run.');
  });
});
