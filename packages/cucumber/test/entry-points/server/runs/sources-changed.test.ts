import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sourcesChangedSince } from '../../../../src/entry-points/server/runs/sources-changed';

let project: string;
const ran = new Date('2026-10-29T10:00:00Z');
const before = new Date('2026-10-29T09:00:00Z');
const after = new Date('2026-10-29T11:00:00Z');
const STEPS = "import { Given } from '@cucumber/cucumber';\n";

function write(relative: string, at: Date, content = ''): void {
  const file = path.join(project, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  fs.utimesSync(file, at, at);
  fs.utimesSync(path.dirname(file), before, before);
}

const launch = () => ({ path: project, root: project, runFile: path.join(project, 'reports', 'semantic-exec.json') });

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'sources-changed-'));
  write('features/orders/cancel.feature', before);
  write('steps/orders.steps.ts', before, STEPS);
  write('src/app.ts', before);
});

afterEach(() => {
  fs.rmSync(project, { recursive: true, force: true });
});

describe('the sources changed since a run', () => {
  it('are none when every file the analysis reads is older than the run', () => {
    expect(sourcesChangedSince(launch(), ran)).toBe(false);
  });

  it('are a feature written since', () => {
    write('features/orders/cancel.feature', after);

    expect(sourcesChangedSince(launch(), ran)).toBe(true);
  });

  it('are a declaration of the suite written since', () => {
    write('semantics/domains/orders/use-cases.ts', after, STEPS);

    expect(sourcesChangedSince(launch(), ran)).toBe(true);
  });

  it('are a feature removed since, its folder written', () => {
    fs.rmSync(path.join(project, 'features', 'orders', 'cancel.feature'));
    write('features/orders/kept.feature', before);
    fs.utimesSync(path.join(project, 'features', 'orders'), after, after);

    expect(sourcesChangedSince(launch(), ran)).toBe(true);
  });

  it('are the configuration of the project written since, which names its routes and their domains', () => {
    write('semantic-cucumber.json', after);

    expect(sourcesChangedSince(launch(), ran)).toBe(true);
  });

  it('are the inventory of routes the project declares, written since', () => {
    write('openapi.json', after);

    expect(sourcesChangedSince({ ...launch(), httpRoutes: 'openapi.json' }, ran)).toBe(true);
  });

  it("leave out the application's own code, the installed packages and the reports, which the analysis does not read", () => {
    write('src/app.ts', after);
    write('node_modules/some-lib/index.ts', after, STEPS);
    write('reports/semantic-report.html', after);

    expect(sourcesChangedSince(launch(), ran)).toBe(false);
  });
});
