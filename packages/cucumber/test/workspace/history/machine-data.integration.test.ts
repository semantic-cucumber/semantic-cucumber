import { execFileSync, type spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bareRepository, cloned, scratch } from '../sharing/hub-fixtures';
import { createProject, environmentOf, homeFolder, libraryCommandIn, libraryRun, libraryRunUnderCi, machineStore, projectFolder, PROJECT_NAME, removeProject, write } from './project-probe';

const TRACE = 'reports/trace.ndjson';

let root: string;
beforeEach(() => {
  createProject();
  root = scratch();
  // The failure names a file of the project and one of the user, as an application's own errors do.
  // It leaves a line of its trace and an image of its replay, each under a name of the machine.
  write('semantic-cucumber.json', JSON.stringify({ sequenceTrace: TRACE }));
  write('steps/steps.ts', "import fs from 'node:fs';\nimport os from 'node:os';\nimport { Given } from '@cucumber/cucumber';\n\nGiven('nothing happens', () => {\n  fs.appendFileSync('reports/trace.ndjson', JSON.stringify({ format: 2, span: { traceId: 't1', spanId: 's1', name: 'pay', category: 'http', status: 'error', startUnixNano: '1', endUnixNano: '2', attributes: { 'exception.stacktrace': `at ${process.cwd()}/src/pay.ts` } } }) + '\\n');\n  globalThis[Symbol.for('@semantic-cucumber/execution-log-replay-assets')] = { byUrl: { [`http://localhost/@fs${process.cwd()}/a.png`]: 'h1' }, contents: { h1: { contentType: 'image/png', base64: '' } }, missing: [`http://localhost/@fs${os.homedir()}/b.png`] };\n  throw new Error(`cannot read ${process.cwd()}/invoices/o1.pdf nor ${os.homedir()}/.shop/o1.pdf`);\n});\n");
});
afterEach(() => {
  removeProject();
  fs.rmSync(root, { recursive: true, force: true });
});

function filesUnder(folder: string): string[] {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).filter((file) => !file.includes(`${path.sep}.git${path.sep}`));
}

/** The files that name the project's folder, the user's, or the machine, each with what it names. */
function namingTheMachine(files: readonly string[]): string[] {
  const names = { project: [projectFolder(), fs.realpathSync(projectFolder())], user: [homeFolder(), fs.realpathSync(homeFolder())], host: [os.hostname()] };
  return files.flatMap((file) => {
    const content = fs.readFileSync(file, 'utf8');
    return Object.entries(names).filter(([, written]) => written.some((name) => content.includes(name))).map(([what]) => `${path.basename(file)} names the ${what}`);
  });
}

function ended(run: ReturnType<typeof spawnSync>, status: number): void {
  expect(run.status, `${String(run.stdout)}${String(run.stderr)}`).toBe(status);
}

describe('the past of a branch, rebuilt', () => {
  it('is measured by the machine too, never by its host name', () => {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: projectFolder() });
    git('init', '--quiet', '--initial-branch=main');
    write('.gitignore', 'node_modules\nreports\n');
    git('add', '--all');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'the suite');

    ended(libraryCommandIn(projectFolder(), environmentOf(homeFolder()), 'history', 'backfill', '--since', '1'), 0);

    expect(machineStore().history.track(PROJECT_NAME, 'main').map((point) => point.measuredBy)).toEqual([machine()]);
  }, 120_000);
});

/** The machine as its own file identifies it. */
function machine(): { readonly kind: 'local'; readonly id: string } {
  return { kind: 'local', id: fs.readFileSync(path.join(path.dirname(machineStore().root), 'machine-id'), 'utf8').trim() };
}

describe('what a run writes', () => {
  it('names neither the folders of the machine nor the machine, in its reports, the store a CI keeps and what is published', () => {
    ended(libraryRunUnderCi(), 1);

    const written = filesUnder(path.join(projectFolder(), 'reports')).filter((file) => !file.endsWith('.log'));
    const names = written.map((file) => path.basename(file));
    expect(names).toEqual(expect.arrayContaining(['semantic-exec.json', `${PROJECT_NAME}.model.json`, 'semantic-report.html', 'model.json']));
    expect(fs.readFileSync(path.join(projectFolder(), 'reports', 'semantic-exec.json'), 'utf8')).toContain('cannot read invoices/o1.pdf nor ~/.shop/o1.pdf');
    expect(fs.readFileSync(path.join(projectFolder(), TRACE), 'utf8')).toContain('at src/pay.ts');
    expect(fs.readFileSync(path.join(projectFolder(), 'reports', 'semantic-exec.json'), 'utf8')).toContain('http://localhost/@fs/a.png');
    expect(namingTheMachine(written)).toEqual([]);

    const repository = bareRepository(root);
    write('semantic-cucumber.json', JSON.stringify({ hub: repository, sequenceTrace: TRACE }));
    ended(libraryRun(), 1);
    ended(libraryCommandIn(projectFolder(), environmentOf(homeFolder()), 'history', 'publish'), 0);

    const published = filesUnder(cloned(repository, root));
    expect(published.filter((file) => file.endsWith('.jsonl'))).toHaveLength(1);
    expect(namingTheMachine(published)).toEqual([]);
    const [track] = machineStore().history.tracks(PROJECT_NAME);
    expect(machineStore().history.track(PROJECT_NAME, track!)[0]!.measuredBy).toEqual(machine());
  }, 240_000);
});
