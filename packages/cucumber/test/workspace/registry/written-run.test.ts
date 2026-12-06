import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';
import { recordWrittenRun } from '../../../src/workspace/registry/written-run';

let project: string;
let file: string;

beforeEach(() => {
  project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-written-')));
  file = path.join(project, 'state', 'projects.json');
  fs.mkdirSync(path.join(project, 'test', 'integration', 'features'), { recursive: true });
});

afterEach(() => {
  fs.rmSync(project, { recursive: true, force: true });
});

const run = () => ({ cwd: project, root: path.join(project, 'test', 'integration'), report: path.join(project, 'reports', 'semantic-exec.html') });

describe('a run the execution formatter reported', () => {
  it('registers its project with the report the formatter wrote, as a run of the CLI does', () => {
    recordWrittenRun(run(), { file, env: {} }, new Date('2026-10-05T08:00:00Z'));

    expect(new ProjectRegistry(file).list()).toEqual([
      expect.objectContaining({ path: project, lastRun: '2026-10-05T08:00:00.000Z', report: run().report }),
    ]);
  });

  it('registers a project as a front when the model of its run lists pages and serves no API, and keeps it so while a model cannot tell', () => {
    const model = path.join(project, 'reports', 'p.model.json');
    fs.mkdirSync(path.dirname(model), { recursive: true });
    const front = () => new ProjectRegistry(file).list()[0]?.front;

    fs.writeFileSync(model, JSON.stringify({ http: null, pages: [{ name: 'home' }] }));
    recordWrittenRun({ ...run(), model }, { file, env: {} }, new Date('2026-10-05T08:00:00Z'));
    expect(front()).toBe(true);

    recordWrittenRun(run(), { file, env: {} }, new Date('2026-10-05T09:00:00Z'));
    expect(front()).toBe(true);

    fs.writeFileSync(model, JSON.stringify({ http: { routes: [] }, pages: [] }));
    recordWrittenRun({ ...run(), model }, { file, env: {} }, new Date('2026-10-05T10:00:00Z'));
    expect(front()).toBe(false);
  });

  it('leaves the full run registered when the run was narrowed to part of the suite', () => {
    recordWrittenRun(run(), { file, env: {} }, new Date('2026-10-05T08:00:00Z'));
    const scenario = { ...run(), report: path.join(project, 'reports', 'ide', 'semantic-exec.html'), partial: true };
    recordWrittenRun(scenario, { file, env: {} }, new Date('2026-10-05T09:00:00Z'));

    expect(new ProjectRegistry(file).list()).toEqual([
      expect.objectContaining({ lastUsed: '2026-10-05T09:00:00.000Z', lastRun: '2026-10-05T08:00:00.000Z', report: run().report }),
    ]);
  });

  it('registers no project in a temporary folder', () => {
    recordWrittenRun(run(), { file, env: {}, temporaryRoots: [path.dirname(project)] });

    expect(fs.existsSync(file)).toBe(false);
  });

  it('registers nothing under CI, nor once the registry is turned off', () => {
    recordWrittenRun(run(), { file, env: { CI: '1' } });
    recordWrittenRun(run(), { file, env: { SEMANTIC_CUCUMBER_NO_REGISTRY: 'true' } });

    expect(fs.existsSync(file)).toBe(false);
  });
});
