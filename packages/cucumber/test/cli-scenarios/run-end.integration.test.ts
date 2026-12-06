import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { registryFile } from '../../src/configuration/user/registry-location';
import { CONTROL_ROUTE } from '../../src/entry-points/server/project-hub';
import { LIBRARY_VERSION } from '../../src/support/library-version';
import { RAISED_AND_TORN_DOWN, SCENARIO_TIMEOUT_MS, ScratchRuns, freePort, run, semanticCucumber } from './run-environment-project';
import type { ScratchProject } from './scratch-project';
import { settingsFileOf } from './semantic-cucumber';

const TWO_STACKS = { mysql: { vars: { DB: 'mysql' } }, postgres: { vars: { DB: 'postgres' } } };

const OUTSIDE_FEATURE = `Feature: Kept outside the features

  Scenario: A scenario beside the features run plays
    Then nothing is played here
`;

const runs = new ScratchRuns();
const servers: http.Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise((resolve) => server.close(resolve));
  await runs.removeAll();
});

/** One end of run for every shape of run: each case is asserted on one stack and on every stack alike. */
const BOTH_ENDS = [
  { end: 'a run on one stack', stack: 'mysql' },
  { end: 'a run on every stack', stack: 'all' },
] as const;

function page(project: ScratchProject): string {
  return project.read('reports/semantic-report.html');
}

async function serverRecordingConfidences(port: number): Promise<string[]> {
  const confided: string[] = [];
  const server = http.createServer((request, response) => {
    if (request.method === 'GET' && request.url === CONTROL_ROUTE) {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ product: 'semantic-cucumber', version: LIBRARY_VERSION, pid: 1, projects: [] }));
      return;
    }
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      if (request.method === 'POST' && request.url === `${CONTROL_ROUTE}/projects`) confided.push(body);
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ id: 'confided', showing: true }));
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  servers.push(server);
  return confided;
}

// Another run of the suite looks for a server from its own port on: it may find this one, and confide its project.
function confidedRunFilesOf(project: ScratchProject, confided: readonly string[]): string[] {
  return confided
    .map((launch) => JSON.parse(launch) as { path: string; runFile: string })
    .filter((launch) => launch.path === project.root)
    .map((launch) => launch.runFile);
}

/** A browser opener that only writes down what it was asked to open. */
function recordingOpener(project: ScratchProject): { readonly path: string; readonly opened: () => string[] } {
  const folder = path.join(path.dirname(project.root), 'opener');
  const journal = path.join(folder, 'opened.log');
  fs.mkdirSync(folder, { recursive: true });
  for (const name of ['open', 'xdg-open']) {
    const script = path.join(folder, name);
    fs.writeFileSync(script, `#!/bin/sh\necho "$1" >> '${journal}'\n`);
    fs.chmodSync(script, 0o755);
  }
  return { path: `${folder}${path.delimiter}${process.env['PATH'] ?? ''}`, opened: () => (fs.existsSync(journal) ? fs.readFileSync(journal, 'utf8').trim().split('\n') : []) };
}

function registeredRunOf(project: ScratchProject): { readonly report?: string; readonly model?: string } {
  const registry = JSON.parse(fs.readFileSync(registryFile({ platform: process.platform, env: {}, home: project.home }), 'utf8')) as {
    readonly projects: readonly { readonly path: string; readonly report?: string; readonly model?: string }[];
  };
  const registered = registry.projects.find((entry) => entry.path === project.root);
  return { ...(registered?.report !== undefined ? { report: registered.report } : {}), ...(registered?.model !== undefined ? { model: registered.model } : {}) };
}

async function eventually(condition: () => boolean, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
}

// What two runs of the same scenarios may tell apart: how long they took, and when they ended — two runs a minute
// apart show two clock times.
function withoutTimings(page: string): string {
  return page
    .replace(/"durationMs":[0-9.]+/g, '"durationMs":0')
    .replace(/"endedAt":[0-9]+/g, '"endedAt":0')
    .replace(/\b[0-9]{1,2}:[0-9]{2} [AP]M\b/g, '0:00 AM');
}

describe('the page of a matrix of one stack', () => {
  it(
    'is the page of a run on that stack, but for the timings',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: { mysql: { vars: { DB: 'mysql' } } }, matrix: [['mysql']] });

      await run(project, ['--stack', 'mysql']);
      const oneStack = page(project);
      await run(project, ['--stack', 'all']);

      expect(withoutTimings(page(project))).toBe(withoutTimings(oneStack));
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('the stacks of a matrix, each in a run of its own', () => {
  it(
    "confide nothing to the user's server: the matrix confides its one page, at its end",
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });
      const port = await freePort();
      const confided = await serverRecordingConfidences(port);
      fs.mkdirSync(path.dirname(settingsFileOf(project)), { recursive: true });
      fs.writeFileSync(settingsFileOf(project), JSON.stringify({ port }));

      await semanticCucumber(project, ['run', '--no-serve', '--reports', 'reports', '--stack', 'all']);

      expect(confidedRunFilesOf(project, confided)).toEqual([path.join(project.root, 'reports', 'semantic-exec.json')]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe.each(BOTH_ENDS)('the end of $end', ({ stack }) => {
  it(
    'confides the written report to a server already listening, under --no-serve',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });
      const port = await freePort();
      const confided = await serverRecordingConfidences(port);

      const outcome = await semanticCucumber(project, ['run', '--no-serve', '--reports', 'reports', '--port', String(port), '--stack', stack]);

      expect(outcome.exitCode).toBe(0);
      expect(confidedRunFilesOf(project, confided).at(-1)).toBe(path.join(project.root, 'reports', 'semantic-exec.json'));
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'opens the written page under --open --no-serve',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });
      const opener = recordingOpener(project);

      await run(project, ['--open', '--stack', stack], { PATH: opener.path });
      await eventually(() => opener.opened().length > 0);

      expect(opener.opened()).toEqual([expect.stringMatching(/^file:.*\/reports\/semantic-report\.html$/)]);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "shows the user's settings file from their home on the page",
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });

      await run(project, ['--stack', stack]);

      expect(page(project)).toContain('~/semantic-cucumber/config.json');
      expect(page(project)).not.toContain(path.join(project.home, 'semantic-cucumber', 'config.json'));
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'analyses only the features it plays, features/ without a Cucumber configuration, for the page as for the model',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS }, { 'outside/outside.feature': OUTSIDE_FEATURE });

      await run(project, ['--stack', stack]);

      expect(page(project)).not.toContain('A scenario beside the features run plays');
      expect(page(project)).toContain('Place an order');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "records the written report and the model in the user's registry",
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });

      await run(project, ['--stack', stack], { SEMANTIC_CUCUMBER_NO_REGISTRY: '' });

      expect(registeredRunOf(project)).toEqual({
        report: path.join(project.root, 'reports', 'semantic-report.html'),
        model: expect.stringMatching(new RegExp(`^${project.root}/reports/[^/]+\\.model\\.json$`)),
      });
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'plays and writes its report, kept out of a store a later version of the library wrote, and says so',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });
      const store = path.join(path.dirname(registryFile({ platform: process.platform, env: {}, home: project.home })), 'store');
      fs.mkdirSync(store, { recursive: true });
      fs.writeFileSync(path.join(store, 'format.json'), JSON.stringify({ format: 2 }));

      const outcome = await run(project, ['--stack', stack], { SEMANTIC_CUCUMBER_NO_REGISTRY: '' });

      expect(outcome.exitCode).toBe(0);
      expect(outcome.stderr).toContain("Run not added to the project's history: a more recent version of semantic-cucumber wrote the results kept on this machine. Update semantic-cucumber in this project.");
      expect(fs.readdirSync(store)).toEqual(['format.json']);
      expect(fs.existsSync(path.join(project.root, 'reports', 'semantic-report.html'))).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );
});
