import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { mergeProject } from '../../../src/workspace/sharing/store-merge';
import type { KeptRun } from '../../../src/workspace/history/branches/kept-runs';
import { snapshot } from '../history/history-fixtures';

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-'));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function runOf(name: string, at: string): KeptRun {
  const files = { model: path.join(home, `${name}.model.json`), at: new Date(at) };
  fs.writeFileSync(files.model, `{"of":"${name}"}`);
  return files;
}

const contentOf = (store: ProjectStore, stack?: string): string => fs.readFileSync(store.latest('shop', 'main', stack)!.model, 'utf8');

describe('a project brought from one store into another', () => {
  it('leaves the more recent measure of a commit where it is, and counts nothing brought', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.history.record('shop', snapshot({ at: '2026-10-07T10:00:00Z', measures: { scenarios: 1, semanticPercent: 10 } }, { commit: 'a1' }));
    const into = new ProjectStore(path.join(home, 'into'));
    into.history.record('shop', snapshot({ at: '2026-10-08T10:00:00Z', measures: { scenarios: 2, semanticPercent: 20 } }, { commit: 'a1' }));

    expect(mergeProject(from, into, 'shop')).toBe(0);
    expect(into.history.track('shop', 'main').map((point) => point.measures.scenarios)).toEqual([2]);
  });

  it('brings each line as it was written, with what this version does not know of it', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    const file = path.join(from.folderOf('shop'), 'history', 'main.jsonl');
    const line = JSON.stringify({ later: { blobs: ['f00'] }, ...snapshot({}, { commit: 'a1' }) });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${line}\n`);
    const into = new ProjectStore(path.join(home, 'into'));

    expect(mergeProject(from, into, 'shop')).toBe(1);
    expect(fs.readFileSync(path.join(into.folderOf('shop'), 'history', 'main.jsonl'), 'utf8')).toBe(`${line}\n`);
  });

  it('brings the last run of each of its stacks', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.history.record('shop', snapshot({ at: '2026-10-07T21:00:00Z' }, { branch: 'main' }));
    from.keepLatest('shop', 'main', runOf('mysql', '2026-10-07T20:00:00Z'), 'mysql');
    from.keepLatest('shop', 'main', runOf('postgres', '2026-10-07T21:00:00Z'), 'postgres');
    const into = new ProjectStore(path.join(home, 'into'));

    mergeProject(from, into, 'shop');

    expect(contentOf(into, 'mysql')).toBe('{"of":"mysql"}');
    expect(contentOf(into, 'postgres')).toBe('{"of":"postgres"}');
  });

  it('keeps the more recent of two runs of a stack, whichever store it comes from', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.history.record('shop', snapshot({ at: '2026-10-07T22:00:00Z' }, { branch: 'main' }));
    from.keepLatest('shop', 'main', runOf('older', '2026-10-07T19:00:00Z'));
    const into = new ProjectStore(path.join(home, 'into'));
    into.history.record('shop', snapshot({ at: '2026-10-07T20:00:00Z' }, { branch: 'main' }));
    into.keepLatest('shop', 'main', runOf('newer', '2026-10-07T20:00:00Z'));

    mergeProject(from, into, 'shop');

    expect(contentOf(into)).toBe('{"of":"newer"}');
  });

  // Two machines on two versions of the library publish the same point, each in its own form.
  it('counts once a measure written in two formats', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    const { format: _format, libraryVersion: _version, measuredBy, played, useCases, ...common } = snapshot({}, { commit: 'a1' });
    const file = path.join(from.folderOf('shop'), 'history', 'main.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ version: 1, ...common, stack: played.stack, source: { kind: measuredBy.kind, name: measuredBy.id }, actions: useCases })}\n`);
    const into = new ProjectStore(path.join(home, 'into'));
    into.history.record('shop', snapshot({}, { commit: 'a1' }));

    expect(mergeProject(from, into, 'shop')).toBe(0);
    expect(into.history.track('shop', 'main')).toHaveLength(1);
  });

  // A git clone dates the files of a results repository when it writes them.
  it('keeps the run that ended last, though the files of the other were written after', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.keepLatest('shop', 'main', runOf('older', '2026-10-07T19:00:00Z'));
    const into = new ProjectStore(path.join(home, 'into'));
    into.keepLatest('shop', 'main', runOf('newer', '2026-10-07T20:00:00Z'));
    fs.utimesSync(into.latest('shop', 'main')!.model, new Date(0), new Date(0));

    mergeProject(from, into, 'shop');

    expect(contentOf(into)).toBe('{"of":"newer"}');
  });

  it('brings a run kept without history under the exact name of its branch, once however often it comes', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.keepLatest('shop', 'feat/x', runOf('slash', '2026-10-07T20:00:00Z'));
    from.history.record('shop', snapshot({ at: '2026-10-07T20:00:00Z' }, { branch: 'feat/y' }));
    const into = new ProjectStore(path.join(home, 'into'));

    expect([mergeProject(from, into, 'shop'), mergeProject(from, into, 'shop')]).toEqual([1, 0]);
    expect(into.keptRuns('shop').tracks()).toEqual(['feat/x']);
  });

  // A project seeded from the registry has its last run and no history yet: the merge still brings that run.
  it('brings the last run of a track that has no history', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.keepLatest('shop', 'main', runOf('seeded', '2026-10-07T20:00:00Z'));
    const into = new ProjectStore(path.join(home, 'into'));

    mergeProject(from, into, 'shop');

    expect(into.latest('shop', 'main')?.at).toEqual(from.latest('shop', 'main')?.at);
    expect(contentOf(into)).toBe('{"of":"seeded"}');
  });
});

describe('the description of a project brought from one store into another', () => {
  const rich = { id: 'shop', name: 'shop', application: 'demo-shop', repository: 'git@gitlab.com:team/shop.git', pathInRepository: 'test', defaultStack: 'postgres' };
  const old = { id: 'shop', name: 'shop', application: 'old-app' };
  const described = (store: ProjectStore) => store.projects().find((project) => project.id === 'shop');

  it('stays the one of the store whose project ran last, though the other store brings an older one', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.describe(old);
    from.history.record('shop', snapshot({ at: '2026-10-07T10:00:00Z' }, { commit: 'a1', branch: 'main' }));
    const into = new ProjectStore(path.join(home, 'into'));
    into.describe(rich);
    into.history.record('shop', snapshot({ at: '2026-10-08T10:00:00Z' }, { commit: 'b2', branch: 'main' }));

    mergeProject(from, into, 'shop');

    expect(described(into)).toEqual(rich);
  });

  it('becomes the one the other store brings when its project ran later, an application renamed travelling with it', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.describe({ ...rich, application: 'shop-renamed' });
    from.history.record('shop', snapshot({ at: '2026-10-08T10:00:00Z' }, { commit: 'b2', branch: 'main' }));
    const into = new ProjectStore(path.join(home, 'into'));
    into.describe(rich);
    into.history.record('shop', snapshot({ at: '2026-10-07T10:00:00Z' }, { commit: 'a1', branch: 'main' }));

    mergeProject(from, into, 'shop');

    expect(described(into)?.application).toBe('shop-renamed');
  });

  it('is dated, for a project with no history, by its last run kept', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.describe(old);
    from.keepLatest('shop', 'main', runOf('seeded', '2026-10-06T10:00:00Z'));
    const into = new ProjectStore(path.join(home, 'into'));
    into.describe(rich);
    into.history.record('shop', snapshot({ at: '2026-10-08T10:00:00Z' }, { commit: 'b2', branch: 'main' }));

    mergeProject(from, into, 'shop');

    expect(described(into)).toEqual(rich);
  });

  it('is the one the other store brings when this store has none', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.describe(old);
    const into = new ProjectStore(path.join(home, 'into'));

    mergeProject(from, into, 'shop');

    expect(described(into)).toEqual(old);
  });

  it('stays the one of this store when both projects ran at the same moment', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.describe(old);
    from.history.record('shop', snapshot({ at: '2026-10-08T10:00:00Z' }, { commit: 'b2', branch: 'main' }));
    const into = new ProjectStore(path.join(home, 'into'));
    into.describe(rich);
    into.history.record('shop', snapshot({ at: '2026-10-08T10:00:00Z' }, { commit: 'b2', branch: 'main' }));

    mergeProject(from, into, 'shop');

    expect(described(into)).toEqual(rich);
  });

  it('is dated by the latest run of any of its branches, history or last run kept', () => {
    const from = new ProjectStore(path.join(home, 'from'));
    from.describe(old);
    from.history.record('shop', snapshot({ at: '2026-10-07T10:00:00Z' }, { commit: 'a1', branch: 'main' }));
    const into = new ProjectStore(path.join(home, 'into'));
    into.describe(rich);
    into.history.record('shop', snapshot({ at: '2026-10-06T10:00:00Z' }, { commit: 'z0', branch: 'main' }));
    into.keepLatest('shop', 'feat/x', runOf('seeded', '2026-10-08T10:00:00Z'));

    mergeProject(from, into, 'shop');

    expect(described(into)).toEqual(rich);
  });
});
