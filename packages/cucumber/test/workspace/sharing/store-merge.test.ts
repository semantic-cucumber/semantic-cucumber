import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { mergeProject } from '../../../src/workspace/sharing/store-merge';
import { snapshot } from '../history/history-fixtures';

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-'));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function runOf(name: string, at: string): { model: string; run: string } {
  const files = { model: path.join(home, `${name}.model.json`), run: path.join(home, `${name}.run.json`) };
  fs.writeFileSync(files.run, '[]');
  fs.writeFileSync(files.model, `{"of":"${name}"}`);
  fs.utimesSync(files.run, new Date(at), new Date(at));
  return files;
}

const contentOf = (store: ProjectStore, stack?: string): string => fs.readFileSync(store.latest('shop', 'main', stack)!.model, 'utf8');

describe('a project brought from one store into another', () => {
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
});
