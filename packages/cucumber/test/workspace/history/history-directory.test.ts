import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HistoryDirectory } from '../../../src/workspace/history/history-directory';
import { snapshot } from './history-fixtures';

function directory(): { root: string; history: HistoryDirectory } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'history-'));
  return { root, history: new HistoryDirectory(root) };
}

describe("a project's history", () => {
  it('keeps one line per snapshot, in a file per branch', () => {
    const { root, history } = directory();

    history.record('shop-1a2b3c', snapshot({}, { commit: 'a1' }));
    history.record('shop-1a2b3c', snapshot({}, { commit: 'b2' }));
    history.record('shop-1a2b3c', snapshot({}, { commit: 'c3', branch: 'feat/refund' }));

    expect(fs.readFileSync(path.join(root, 'shop-1a2b3c', 'history', 'main.jsonl'), 'utf8').trim().split('\n')).toHaveLength(2);
    expect(history.track('shop-1a2b3c', 'feat/refund').map((line) => line.revision.commit)).toEqual(['c3']);
  });

  it('measures a commit once: running it again replaces its point', () => {
    const { history } = directory();

    history.record('shop', snapshot({ at: '2026-10-06T10:00:00.000Z', measures: { scenarios: 16, semanticPercent: 80 } }));
    history.record('shop', snapshot({ at: '2026-10-06T11:00:00.000Z', measures: { scenarios: 17, semanticPercent: 80 } }));

    expect(history.track('shop', 'main').map((line) => line.measures.scenarios)).toEqual([17]);
  });

  it('keeps every run of a tree with changes, which its commit does not reproduce', () => {
    const { history } = directory();

    history.record('shop', snapshot({ at: '2026-10-06T10:00:00.000Z' }, { dirty: true }));
    history.record('shop', snapshot({ at: '2026-10-06T11:00:00.000Z' }, { dirty: true }));

    expect(history.track('shop', 'main')).toHaveLength(2);
  });

  it('keeps the same commit measured by another source or on another stack', () => {
    const { history } = directory();

    history.record('shop', snapshot());
    history.record('shop', snapshot({ source: { kind: 'ci', name: 'integration' } }));
    history.record('shop', snapshot({ stack: 'postgres' }));

    expect(history.track('shop', 'main')).toHaveLength(3);
  });

  it('reads a branch oldest first, skipping a line that does not read', () => {
    const { root, history } = directory();
    history.record('shop', snapshot({ at: '2026-10-06T11:00:00.000Z' }, { commit: 'b2' }));
    history.record('shop', snapshot({ at: '2026-10-05T11:00:00.000Z' }, { commit: 'a1' }));
    fs.appendFileSync(path.join(root, 'shop', 'history', 'main.jsonl'), '{"version":1,"at":\n');

    expect(history.track('shop', 'main').map((line) => line.revision.commit)).toEqual(['a1', 'b2']);
  });

  it('reads a branch again once another process wrote it, and gives each reader its own list', () => {
    const { root, history } = directory();
    history.record('shop', snapshot({ at: '2026-10-05T10:00:00Z' }, { commit: 'a1' }));
    const first = history.track('shop', 'main');
    first.pop();

    const file = path.join(root, 'shop', 'history', 'main.jsonl');
    fs.appendFileSync(file, `${JSON.stringify(snapshot({ at: '2026-10-06T10:00:00Z' }, { commit: 'b2' }))}\n`);
    const later = new Date(Date.now() + 5_000);
    fs.utimesSync(file, later, later);

    expect(history.track('shop', 'main').map((line) => line.revision.commit)).toEqual(['a1', 'b2']);
  });

  it('has nothing for a project never measured', () => {
    expect(directory().history.track('unknown', 'main')).toEqual([]);
  });

  it('gives a detached HEAD a file of its own', () => {
    const { history } = directory();

    history.record('shop', snapshot({}, { branch: null }));

    expect(history.track('shop', 'no-branch')).toHaveLength(1);
    expect(history.track('shop', 'main')).toEqual([]);
  });

  it('drops the snapshots it is asked to, and a file left empty', () => {
    const { root, history } = directory();
    history.record('shop', snapshot({}, { commit: 'a1' }));
    history.record('shop', snapshot({ source: { kind: 'local', name: 'fake' } }, { commit: 'b2', branch: 'feat' }));

    history.remove('shop', (line) => line.source.name === 'fake');

    expect(history.track('shop', 'main')).toHaveLength(1);
    expect(fs.existsSync(path.join(root, 'shop', 'feat.jsonl'))).toBe(false);
  });
});
