import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectStore } from '../../../../src/workspace/history/project-store';
import type { KeptRun } from '../../../../src/workspace/history/branches/kept-runs';
import { snapshot } from '../history-fixtures';

let home: string;
let store: ProjectStore;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-runs-'));
  store = new ProjectStore(path.join(home, 'store'));
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

function files(of: string): KeptRun {
  const model = path.join(home, `${of}.model.json`);
  fs.writeFileSync(model, `{"of":"${of}"}`);
  return { model, at: new Date('2026-10-07T20:00:00Z') };
}

/** The one folder a store of format 1 gave to `feat/x` and `feat-x`, its last run bearing no branch. */
function formerFolder(stack = ''): string {
  const folder = path.join(store.folderOf('shop'), 'latest', 'feat-x', ...(stack === '' ? [] : ['stacks', stack]));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'model.json'), '{"of":"former"}');
  fs.writeFileSync(path.join(folder, 'run.json'), '[]');
  fs.writeFileSync(path.join(folder, 'at.json'), '{"at":"2026-10-06T10:00:00.000Z"}');
  return folder;
}

const ranOn = (branch: string, at: string, stack = ''): boolean => store.history.record('shop', snapshot({ at, played: { stack } }, { branch, commit: `${branch} ${at}` }));
const keptOf = (branch: string, stack?: string): string | undefined => {
  const kept = store.latest('shop', branch, stack);
  return kept === undefined ? undefined : (JSON.parse(fs.readFileSync(kept.model, 'utf8')) as { of: string }).of;
};

describe('the last run of each branch', () => {
  it('is its model and when it ended, in place of what a former version kept there, its run file included', () => {
    const folder = formerFolder();
    ranOn('feat-x', '2026-10-06T10:00:00.000Z');

    store.keepLatest('shop', 'feat-x', files('next'));

    expect(fs.readdirSync(folder).sort()).toEqual(['at.json', 'model.json']);
    expect(JSON.parse(fs.readFileSync(path.join(folder, 'at.json'), 'utf8'))).toEqual({ at: '2026-10-07T20:00:00.000Z', track: 'feat-x' });
  });

  it('is read from what a former version kept, dated as it was, and nothing there is touched', () => {
    const folder = formerFolder();
    ranOn('feat-x', '2026-10-06T10:00:00.000Z');

    expect(store.latest('shop', 'feat-x')).toEqual({ model: path.join(folder, 'model.json'), at: new Date('2026-10-06T10:00:00.000Z') });
    expect(Object.fromEntries(fs.readdirSync(folder).map((name) => [name, fs.readFileSync(path.join(folder, name), 'utf8')]))).toEqual({
      'model.json': '{"of":"former"}',
      'run.json': '[]',
      'at.json': '{"at":"2026-10-06T10:00:00.000Z"}',
    });
  });

  it('is dated by its model where the date beside it is lost, and is none when neither tells it', () => {
    const folder = formerFolder();
    ranOn('feat-x', '2026-10-06T10:00:00.000Z');
    fs.writeFileSync(path.join(folder, 'at.json'), '{"at":');

    expect(store.latest('shop', 'feat-x')).toBeUndefined();

    fs.writeFileSync(path.join(folder, 'model.json'), JSON.stringify({ execution: { summary: { endedAt: Date.UTC(2026, 9, 6, 10) } } }));

    expect(store.latest('shop', 'feat-x')?.at).toEqual(new Date('2026-10-06T10:00:00.000Z'));
  });

  it('is its own, for two branches whose names look alike', () => {
    store.keepLatest('shop', 'feat/x', files('slash'));
    store.keepLatest('shop', 'feat-x', files('dash'));

    expect([keptOf('feat/x'), keptOf('feat-x')]).toEqual(['slash', 'dash']);
    expect(store.keptRuns('shop').tracks()).toEqual(['feat-x', 'feat/x']);
  });
});

describe('a run kept by a store of format 1, in a folder two branches shared', () => {
  // A merge brings the points of a store before its runs, and a branch may run again elsewhere.
  it('stays that of the branch it was measured on, though the other ran since', () => {
    formerFolder();
    ranOn('feat/x', '2026-10-06T10:00:02.000Z');

    ranOn('feat-x', '2026-10-08T10:00:00.000Z');

    expect([keptOf('feat/x'), keptOf('feat-x')]).toEqual(['former', undefined]);
  });

  it('is never attributed by a point rebuilt from the code, which no run left', () => {
    formerFolder();
    ranOn('feat/x', '2026-10-06T10:00:02.000Z');
    store.history.record('shop', snapshot({ at: '2026-10-06T10:00:00.000Z', origin: 'analysis' }, { branch: 'feat-x', commit: 'rebuilt' }));

    expect(keptOf('feat/x')).toBe('former');
  });

  it('belongs to a branch of its folder when no point was kept on its stack', () => {
    formerFolder('narrow');
    ranOn('feat/x', '2026-10-06T10:00:02.000Z', 'full');

    expect(keptOf('feat/x', 'narrow')).toBe('former');
  });

  it('is found under the folder a former version named after a stack of several systems', () => {
    formerFolder('mysql%20%2B%20kafka');
    ranOn('feat-x', '2026-10-06T10:00:02.000Z', 'mysql + kafka');

    expect(keptOf('feat-x', 'mysql + kafka')).toBe('former');
    expect(store.keptRuns('shop').stacks('feat-x')).toEqual(['mysql + kafka']);
  });

  it('names no other branch when a first run is interrupted between its two files', () => {
    const rename = fs.renameSync;
    const failing = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      rename(from, to);
      if (String(to).endsWith('model.json')) throw new Error('interrupted');
    });
    expect(() => store.keepLatest('shop', 'feat/x', files('next'))).toThrow('interrupted');
    failing.mockRestore();

    expect(store.keptRuns('shop').tracks()).toEqual(['feat/x']);
  });

  it('belongs to the branch that ran last, which had replaced the run of the other', () => {
    formerFolder();
    ranOn('feat-x', '2026-10-05T10:00:00.000Z');
    ranOn('feat/x', '2026-10-06T10:00:00.000Z');

    expect([keptOf('feat/x'), keptOf('feat-x')]).toEqual(['former', undefined]);
  });

  it('is attributed stack by stack', () => {
    formerFolder('mysql');
    ranOn('feat/x', '2026-10-05T10:00:00.000Z', 'mysql');
    ranOn('feat-x', '2026-10-06T10:00:00.000Z', 'postgres');

    expect([keptOf('feat/x', 'mysql'), keptOf('feat-x', 'mysql')]).toEqual(['former', undefined]);
    expect(store.keptRuns('shop').stacks('feat/x')).toEqual(['mysql']);
  });

  it('belongs to the branch its folder names when no history tells otherwise', () => {
    formerFolder();

    expect(store.keptRuns('shop').tracks()).toEqual(['feat-x']);
  });

  it('gives way to the next run of its branch, its files gone from the shared folder', () => {
    const former = formerFolder();
    ranOn('feat/x', '2026-10-06T10:00:00.000Z');

    store.keepLatest('shop', 'feat/x', files('next'));

    expect(keptOf('feat/x')).toBe('next');
    expect(fs.readdirSync(former)).toEqual([]);
    expect(store.keptRuns('shop').tracks()).toEqual(['feat/x']);
  });
});
