import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runProjects } from '../../../../src/entry-points/cli/commands/projects-command';
import { ProjectRegistry } from '../../../../src/workspace/registry/project-registry';
import { localDateTime } from '../../../../src/workspace/registry/local-date-time';

let home: string;
let file: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-projects-'));
  file = path.join(home, 'projects.json');
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function play(argv: string[], reportOf?: (project: { readonly name: string }) => string | undefined, referenceDateOf?: (project: { readonly name: string }) => Date | undefined) {
  const out: string[] = [];
  const err: string[] = [];
  const opened: string[] = [];
  const code = runProjects(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, {
    registry: new ProjectRegistry(file),
    registryFile: file,
    open: (target) => opened.push(target),
    translate: createTranslator(CATALOGS.en, 'en'),
    ...(reportOf !== undefined ? { reportOf } : {}),
    ...(referenceDateOf !== undefined ? { referenceDateOf } : {}),
  });
  return { code, out: out.join('\n'), err: err.join('\n'), opened };
}

function projectWithReport(folder: string, name: string, at: string): string {
  const directory = path.join(home, folder);
  fs.mkdirSync(path.join(directory, 'reports'), { recursive: true });
  const report = path.join(directory, 'reports', 'semantic-report.html');
  fs.writeFileSync(report, '<html>');
  new ProjectRegistry(file).record({ path: directory, name, at: new Date(at), run: { at: new Date(at), report } });
  return report;
}

describe('semantic-cucumber projects', () => {
  it('says how projects come into the list, and where the registry is, when there is none yet', () => {
    const { code, out } = play([]);

    expect(code).toBe(0);
    expect(out).toContain('No project yet');
    expect(out).toContain(file);
    expect(out).toContain('SEMANTIC_CUCUMBER_NO_REGISTRY=1');
  });

  it('lists the projects, numbered, the most recently used first, with their last run', () => {
    projectWithReport('back', 'orders', '2026-10-05T08:00:00Z');
    fs.mkdirSync(path.join(home, 'front'));
    new ProjectRegistry(file).record({ path: path.join(home, 'front'), name: 'storefront', at: new Date('2026-10-05T09:00:00Z') });

    const { out } = play([]);

    expect(out).toMatch(/1\. storefront — no run yet\n\s+.*front/);
    expect(out).toMatch(/2\. orders — last run \d{4}-\d{2}-\d{2} \d{2}:\d{2}\n\s+.*back/);
  });

  it('dates a project by its run of reference, not by a partial run the registry saw since', () => {
    projectWithReport('back', 'orders', '2026-10-05T18:00:00Z');
    const complete = new Date('2026-10-04T08:30:00Z');

    const { out } = play([], undefined, (project) => (project.name === 'orders' ? complete : undefined));

    expect(out).toContain(`orders — last run ${localDateTime(complete.toISOString())}`);
  });

  it('opens the last report of a project, by its number or by its name', () => {
    const report = projectWithReport('back', 'orders', '2026-10-05T08:00:00Z');

    expect(play(['open', '1']).opened).toEqual([pathToFileURL(report).href]);
    expect(play(['open', 'orders']).opened).toEqual([pathToFileURL(report).href]);
  });

  it('opens the report of its run of reference rather than the file its last run wrote, which a partial run overwrites', () => {
    projectWithReport('back', 'orders', '2026-10-05T08:00:00Z');

    const { opened } = play(['open', 'orders'], (project) => `<html>${project.name}, its last complete run</html>`);

    expect(opened).toHaveLength(1);
    expect(fs.readFileSync(fileURLToPath(opened[0]!), 'utf8')).toBe('<html>orders, its last complete run</html>');
  });

  it('asks for a number when two clones bear the same name', () => {
    projectWithReport('one', 'orders', '2026-10-05T08:00:00Z');
    projectWithReport('two', 'orders', '2026-10-05T09:00:00Z');

    const { code, err, opened } = play(['open', 'orders']);

    expect(code).toBe(1);
    expect(err).toContain('give the number of one (1, 2)');
    expect(opened).toEqual([]);
  });

  it('says a project has no report yet rather than open nothing', () => {
    fs.mkdirSync(path.join(home, 'front'));
    new ProjectRegistry(file).record({ path: path.join(home, 'front'), name: 'storefront', at: new Date() });

    const { code, err } = play(['open', '1']);

    expect(code).toBe(1);
    expect(err).toContain('storefront has no report yet');
  });

  it('forgets a project by its number, its folder untouched, and says a command played in it lists it again', () => {
    projectWithReport('one', 'orders', '2026-10-05T08:00:00Z');
    projectWithReport('two', 'orders', '2026-10-05T09:00:00Z');

    const { code, out } = play(['forget', '1']);

    expect(code).toBe(0);
    expect(out).toContain(`orders is out of your projects (${path.join(home, 'two')})`);
    expect(new ProjectRegistry(file).list().map((project) => project.path)).toEqual([path.join(home, 'one')]);
    expect(fs.existsSync(path.join(home, 'two'))).toBe(true);
  });

  it('asks for a number to forget one of two projects bearing the same name, and forgets neither', () => {
    projectWithReport('one', 'orders', '2026-10-05T08:00:00Z');
    projectWithReport('two', 'orders', '2026-10-05T09:00:00Z');

    expect(play(['forget', 'orders']).code).toBe(1);
    expect(new ProjectRegistry(file).list()).toHaveLength(2);
  });

  it('refuses a project it does not know, and a malformed command', () => {
    expect(play(['open', 'nowhere']).err).toContain('No project nowhere');
    expect(play(['open']).err).toContain('Usage: semantic-cucumber projects');
  });
});
