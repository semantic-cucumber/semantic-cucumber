import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { packageBin } from '../fixtures/package-bin';
import { runProcess, type ProcessOutcome } from './processes';
import { cucumberSuite } from './project-templates';
import { SCENARIO_TIMEOUT_MS, freePort } from './run-environment-project';
import { ScratchProject } from './scratch-project';
import { isolatedEnvironment } from './semantic-cucumber';

const projects: ScratchProject[] = [];

afterEach(() => {
  for (const project of projects.splice(0)) project.remove();
});

function projectOf(files: Readonly<Record<string, string>> = {}): ScratchProject {
  const project = ScratchProject.create('formatter-options', { ...cucumberSuite(), ...files });
  projects.push(project);
  return project;
}

interface Started {
  readonly env?: NodeJS.ProcessEnv;
  /** Read once the page is served: the process then waits for its readers, and is stopped. */
  readonly whenServed?: (address: string) => Promise<void>;
}

/** The project's own Cucumber command, with the library's formatter, as a team writes it in its script. */
function ownCucumber(project: ScratchProject, options: Readonly<Record<string, unknown>>, { env = {}, whenServed }: Started = {}): Promise<ProcessOutcome> {
  const [command, args] = packageBin('@cucumber/cucumber', 'cucumber-js', [
    'features', '--import', 'steps/**/*.ts', '--format', '@semantic-cucumber/cucumber/execution-report', '--format-options', JSON.stringify(options),
  ]);
  return runProcess(command, args, {
    cwd: project.root,
    env: { ...isolatedEnvironment(project), NODE_OPTIONS: '--import tsx', ...env },
    timeoutMs: SCENARIO_TIMEOUT_MS / 2,
    started: (child) => {
      if (whenServed === undefined) return;
      let said = '';
      let reading = false;
      child.stderr?.on('data', (chunk: Buffer) => {
        said += chunk.toString();
        const address = /http:\/\/localhost:\d+\//.exec(said)?.[0];
        if (address === undefined || reading) return;
        reading = true;
        void whenServed(address).finally(() => child.kill('SIGKILL'));
      });
    },
  });
}

/** A browser opener that only writes down what it was asked to open. */
function recordingOpener(project: ScratchProject): { readonly path: string; readonly opened: () => string } {
  const folder = path.join(path.dirname(project.root), 'opener');
  const journal = path.join(folder, 'opened.log');
  fs.mkdirSync(folder);
  for (const name of ['open', 'xdg-open']) fs.writeFileSync(path.join(folder, name), `#!/bin/sh\necho "$1" >> '${journal}'\n`, { mode: 0o755 });
  return { path: `${folder}${path.delimiter}${process.env['PATH'] ?? ''}`, opened: () => (fs.existsSync(journal) ? fs.readFileSync(journal, 'utf8') : '') };
}

async function eventually(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!condition() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
}

const pageAt = async (address: string): Promise<string> => (await fetch(address)).text();

describe('the page the formatter gives, under --format-options', () => {
  it(
    'is written in out and served nowhere, the outcomes of the run being kept in run',
    async () => {
      const project = projectOf();

      const { exitCode, stderr } = await ownCucumber(project, { out: 'pages/orders.html', run: 'kept/orders.json' });

      expect(exitCode).toBe(0);
      expect(project.read('pages/orders.html')).toContain('A customer places an order for an item in stock');
      expect(JSON.parse(project.read('kept/orders.json'))).toMatchObject({ runs: [{ scenario: 'A customer places an order for an item in stock', status: 'passed' }] });
      expect(stderr).not.toContain('http://localhost');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'is served on port when nothing says where to write it',
    async () => {
      const project = projectOf();
      const port = await freePort();
      let served = { address: '', page: '' };

      await ownCucumber(project, { port }, { whenServed: async (address) => void (served = { address, page: await pageAt(address) }) });

      expect(served.address).toBe(`http://localhost:${port}/`);
      expect(served.page).toContain('A customer places an order for an item in stock');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'is both written and served with serve',
    async () => {
      const project = projectOf();
      let page = '';

      await ownCucumber(project, { out: 'orders.html', serve: true, port: await freePort() }, { whenServed: async (address) => void (page = await pageAt(address)) });

      expect(page).toContain('A customer places an order for an item in stock');
      expect(project.has('orders.html')).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it.skipIf(process.platform === 'win32')(
    'is opened once written with open, and not without it',
    async () => {
      const project = projectOf();
      const opener = recordingOpener(project);

      await ownCucumber(project, { out: 'closed.html' }, { env: { PATH: opener.path } });
      await ownCucumber(project, { out: 'opened.html', open: true }, { env: { PATH: opener.path } });
      await eventually(() => opener.opened() !== '');

      expect(opener.opened()).toMatch(/^file:.*\/opened\.html\n$/);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'analyses the suite under root alone',
    async () => {
      const project = projectOf({ 'former/features/return.feature': 'Feature: Return\n\n  Scenario: A parcel comes back\n    Given a parcel\n' });

      await ownCucumber(project, { out: 'whole.html', run: 'reports/semantic-exec.json' });
      await ownCucumber(project, { out: 'features-only.html', run: 'reports/semantic-exec.json', root: 'features' });

      expect(project.read('whole.html')).toContain('A parcel comes back');
      expect(project.read('features-only.html')).not.toContain('A parcel comes back');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'joins the calls of trace, emptied of the former run before the scenarios',
    async () => {
      const project = projectOf({ 'calls.ndjson': '{"former":"run"}\n' });

      const { stderr } = await ownCucumber(project, { out: 'orders.html', trace: 'calls.ndjson' });
      const missing = await ownCucumber(project, { out: 'orders.html', trace: 'nowhere.ndjson' });

      expect(project.read('calls.ndjson')).toBe('');
      expect(stderr).not.toContain('nowhere.ndjson');
      expect(missing.stderr).toContain(path.join(project.root, 'nowhere.ndjson'));
    },
    SCENARIO_TIMEOUT_MS,
  );
});
