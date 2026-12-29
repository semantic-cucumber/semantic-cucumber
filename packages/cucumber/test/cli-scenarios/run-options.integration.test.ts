import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CliTerminal } from './cli-terminal';
import { cucumberSuite } from './project-templates';
import { RAISED_AND_TORN_DOWN, SCENARIO_TIMEOUT_MS, ScratchRuns, eventsOf, freePort, run, semanticCucumber } from './run-environment-project';
import type { ProjectFiles, ScratchProject } from './scratch-project';

const runs = new ScratchRuns();

afterEach(() => runs.removeAll());

const API = JSON.stringify({
  openapi: '3.0.0',
  info: { title: 'shop', version: '1' },
  paths: { '/orders': { get: { responses: {} }, post: { responses: {} } }, '/monitoring/health': { get: { responses: {} } } },
});

/** The suite a project keeps below its root, and nothing to play at the root itself. */
function suiteBelow(folder: string): ProjectFiles {
  const { 'package.json': manifest, ...suite } = cucumberSuite();
  return { ...Object.fromEntries(Object.entries(suite).map(([file, content]) => [`${folder}/${file}`, content])), 'package.json': manifest! };
}

function modelIn(project: ScratchProject, reports: string): { readonly http?: { readonly routes: readonly { readonly path: string }[]; readonly exclude: readonly string[] } } {
  const folder = path.join(project.root, reports);
  const file = fs.readdirSync(folder).find((name) => name.endsWith('.model.json'))!;
  return JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')) as ReturnType<typeof modelIn>;
}

function somethingListensOn(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

describe('where semantic-cucumber run plays, and where it writes', () => {
  it(
    'plays the suite under --root, and writes under --reports',
    async () => {
      const project = runs.project({}, { ...suiteBelow('checkout'), 'features/ordering/place-order.feature': 'Feature: Another suite\n' });

      const outcome = await run(project, ['--root', 'checkout', '--reports', 'nightly']);

      expect(outcome.exitCode).toBe(0);
      expect(project.read('nightly/semantic-exec.json')).toContain('A customer places an order for an item in stock');
      expect(project.has('reports')).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('the routes semantic-cucumber run counts', () => {
  it(
    'are those --http-routes names, but the ones --http-exclude leaves out',
    async () => {
      const project = runs.project({}, { 'contract/shop-api.json': API });

      await run(project);
      const without = modelIn(project, 'reports').http;
      await run(project, ['--http-routes', 'contract/shop-api.json', '--http-exclude', '/monitoring/*']);
      const { http } = modelIn(project, 'reports');

      expect(without?.routes).toBeUndefined();
      expect(http?.routes.map((route) => route.path)).toEqual(['/orders', '/orders', '/monitoring/health']);
      expect(http?.exclude).toEqual(['/monitoring/*']);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('semantic-cucumber run --reuse-env --fresh', () => {
  it(
    'stops the environment kept by the last run and starts another, though the kept one still fits',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });

      await run(project, ['--reuse-env']);
      const outcome = await run(project, ['--reuse-env', '--fresh']);
      const events = eventsOf(project);
      await semanticCucumber(project, ['env', 'down']);

      expect(outcome.exitCode).toBe(0);
      expect(events).toEqual(['up', 'scenarios', 'down', 'up', 'scenarios']);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('semantic-cucumber run --serve', () => {
  it(
    'leaves the report served on the port --port gives, out of a terminal too',
    async () => {
      const project = runs.project({});
      const port = await freePort();
      try {
        const outcome = await semanticCucumber(project, ['run', '--serve', '--port', String(port)]);

        expect(outcome.exitCode).toBe(0);
        expect(outcome.stdout).toContain(`http://localhost:${port}/projects/`);
        expect(await somethingListensOn(port)).toBe(true);
      } finally {
        await semanticCucumber(project, ['server', 'stop', '--port', String(port)]);
      }
      expect(await somethingListensOn(port)).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('semantic-cucumber run --no-serve, in a terminal', () => {
  it(
    'writes the report and returns, where run alone would serve it',
    async () => {
      const project = runs.project({});
      const port = await freePort();
      const terminal = await CliTerminal.start(project, 'run', '--no-serve', '--port', String(port));
      try {
        expect(await terminal.exitCode()).toBe(0);
        expect(await somethingListensOn(port)).toBe(false);
        expect(project.has('reports/semantic-report.html')).toBe(true);
      } finally {
        await terminal.close();
        await semanticCucumber(project, ['server', 'stop', '--port', String(port)]);
      }
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('semantic-cucumber run --observe', () => {
  it(
    'keeps what each step touched, which a run without it leaves out',
    async () => {
      const semantics = { 'semantics/init.ts': "import { Actors, initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ actors: { customer: Actors.Anonymous } });\n" };
      const project = runs.project({}, semantics);

      await run(project);
      const without = project.read('reports/semantic-exec.json');
      await run(project, ['--observe']);

      expect(without).not.toContain('"observed":');
      expect(project.read('reports/semantic-exec.json')).toContain('"observed":');
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('semantic-cucumber run on a port no user may listen on', () => {
  it(
    'raises nothing and exits with 2',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });

      const outcome = await run(project, ['--port', '80']);

      expect(outcome.exitCode).toBe(2);
      expect(outcome.stderr).toContain('80');
      expect(eventsOf(project)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});
