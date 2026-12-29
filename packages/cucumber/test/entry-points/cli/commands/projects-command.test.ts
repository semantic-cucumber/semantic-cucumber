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

  it('lists a project under the name it chose, and opens it by that name or by the one of its package', () => {
    projectWithReport('back', '@shop/orders', '2026-10-05T08:00:00Z');
    fs.writeFileSync(path.join(home, 'back', 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'k3v9x2mq4tza', name: 'Commandes' } }));

    expect(play([]).out).toContain('Commandes');
    expect(play(['open', 'Commandes']).opened).toHaveLength(1);
    expect(play(['open', '@shop/orders']).opened).toHaveLength(1);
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

  it('writes the report of a scoped project to a file named after its id and its folder, so that two clones never write the same', () => {
    projectWithReport('front', '@demo/storefront', '2026-10-05T08:00:00Z');

    const { opened } = play(['open', '1'], (project) => `<html>${project.name}</html>`);

    // '@demo/storefront': leading @ dropped, '/' becomes a dash, then the hash of the folder.
    expect(opened).toEqual([expect.stringMatching(/\/semantic-cucumber\/demo-storefront-[0-9a-f]{6}\.html$/)]);
  });

  it('asks for a number when two clones bear the same name', () => {
    projectWithReport('one', 'orders', '2026-10-05T08:00:00Z');
    projectWithReport('two', 'orders', '2026-10-05T09:00:00Z');

    const { code, err, opened } = play(['open', 'orders']);

    expect(code).toBe(2);
    expect(err).toContain('Give the number of one (1, 2)');
    expect(opened).toEqual([]);
  });

  it('says a project has no report yet rather than open nothing', () => {
    fs.mkdirSync(path.join(home, 'front'));
    new ProjectRegistry(file).record({ path: path.join(home, 'front'), name: 'storefront', at: new Date() });

    const { code, err } = play(['open', '1']);

    expect(code).toBe(2);
    expect(err).toContain('storefront has no report yet');
  });

  it('lists the clones of a project under it, each numbered with its own run, one whose folder is missing among them', () => {
    const gone = path.join(home, 'gone');
    fs.writeFileSync(file, JSON.stringify({ format: 2, projects: [{ id: 'k3v9x2mq4tza', name: 'Commandes', clones: [{ path: gone, name: '@shop/orders', lastUsed: '2026-10-08T08:00:00.000Z' }] }] }));
    projectWithReport('one', '@shop/orders', '2026-10-07T08:00:00Z');
    projectWithReport('billing', 'billing', '2026-10-06T08:00:00Z');
    projectWithReport('two', '@shop/orders', '2026-10-05T08:00:00Z');
    for (const folder of ['one', 'two']) fs.writeFileSync(path.join(home, folder, 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'k3v9x2mq4tza', name: 'Commandes' } }));

    const lines = play([]).out.split('\n').slice(1, 7);

    expect(lines[0]).toBe('  Commandes — 3 clones');
    expect(lines[1]).toMatch(/^ {5}1\. .*one — last run 2026-10-07/);
    expect(lines[2]).toMatch(/^ {5}2\. .*two — last run 2026-10-05/);
    expect(lines[3]).toMatch(/^ {5}3\. .*gone — no run yet, folder not found$/);
    expect(lines[4]).toMatch(/^ {2}4\. billing — last run 2026-10-06/);
    expect(play(['forget', '3']).out).toContain(gone);
    expect(play([]).out).toContain('Commandes — 2 clones');
  });

  describe('with a project whose folder is missing', () => {
    beforeEach(() => {
      const gone = path.join(home, 'gone');
      new ProjectRegistry(file).record({ path: gone, name: 'billing', at: new Date('2026-10-06T08:00:00Z'), run: { at: new Date('2026-10-06T08:00:00Z'), report: path.join(gone, 'reports', 'semantic-report.html') } });
      projectWithReport('back', 'orders', '2026-10-05T08:00:00Z');
    });

    it('lists it last, saying its folder is not found', () => {
      const { out } = play([]);

      expect(out).toMatch(/1\. orders — last run [^\n]+\n/);
      expect(out).toMatch(/2\. billing — last run [^\n]+folder not found\n\s+.*gone/);
    });

    it('forgets it on request', () => {
      expect(play(['forget', 'billing']).code).toBe(0);

      expect(play([]).out).not.toContain('billing');
    });

    it('opens the report the machine kept of it, and says its folder is not found when there is none', () => {
      expect(play(['open', 'billing'], () => '<html>kept').opened).toHaveLength(1);

      const { code, err } = play(['open', 'billing']);
      expect(code).toBe(2);
      expect(err).toContain(path.join(home, 'gone'));
      expect(err).toContain('not found');
    });

    it('leaves its name to a project whose folder is there when a report is opened, and asks which one to forget', () => {
      const report = projectWithReport('billing-again', 'billing', '2026-10-07T08:00:00Z');

      expect(play(['open', 'billing']).opened).toEqual([pathToFileURL(report).href]);
      expect(play(['forget', 'billing'])).toMatchObject({ code: 2, err: expect.stringContaining('1, 2') });
    });
  });

  it('forgets a project by its number, its folder untouched, and says a command played in it lists it again', () => {
    projectWithReport('one', 'orders', '2026-10-05T08:00:00Z');
    projectWithReport('two', 'orders', '2026-10-05T09:00:00Z');

    const { code, out } = play(['forget', '1']);

    expect(code).toBe(0);
    expect(out).toContain(`${path.join(home, 'two')} (orders) is out of the list`);
    expect(new ProjectRegistry(file).list().map((project) => project.path)).toEqual([path.join(home, 'one')]);
    expect(fs.existsSync(path.join(home, 'two'))).toBe(true);
  });

  it('asks for a number to forget one of two projects bearing the same name, and forgets neither', () => {
    projectWithReport('one', 'orders', '2026-10-05T08:00:00Z');
    projectWithReport('two', 'orders', '2026-10-05T09:00:00Z');

    expect(play(['forget', 'orders']).code).toBe(2);
    expect(new ProjectRegistry(file).list()).toHaveLength(2);
  });

  it('neither reads nor writes a registry a later version wrote, and says to update', () => {
    fs.writeFileSync(file, JSON.stringify({ format: 3, projects: [{ path: home, name: 'shop' }] }));

    for (const argv of [[], ['open', 'shop'], ['forget', 'shop']]) expect(play(argv)).toMatchObject({ code: 2, out: '', err: expect.stringContaining('Update semantic-cucumber') });
  });

  it('refuses a project it does not know, and a malformed command', () => {
    expect(play(['open', 'nowhere']).err).toContain('No project nowhere');
    expect(play(['open']).err).toContain('Usage: semantic-cucumber projects');
  });
});
