import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HistoryDirectory } from '../../../src/workspace/history/history-directory';
import { snapshot } from './history-fixtures';

function directory(): { root: string; history: HistoryDirectory } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'history-'));
  return { root, history: new HistoryDirectory(root) };
}

describe("a project's history", () => {
  afterEach(() => vi.restoreAllMocks());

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
    history.record('shop', snapshot({ measuredBy: { kind: 'ci', id: 'integration' } }));
    history.record('shop', snapshot({ played: { stack: 'postgres' } }));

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
    history.record('shop', snapshot({ measuredBy: { kind: 'local', id: 'fake' } }, { commit: 'b2', branch: 'feat' }));

    const featTrack = path.join(root, 'shop', 'history', 'feat.jsonl');
    expect(fs.existsSync(featTrack)).toBe(true);

    history.remove('shop', (line) => line.measuredBy.id === 'fake');

    expect(history.track('shop', 'main')).toHaveLength(1);
    expect(fs.existsSync(featTrack)).toBe(false);
  });

  // A later version of the library may write in the same file: this one cannot read its points, and must not lose them.
  it('keeps as they are the lines it cannot read, when it records a point and when it takes one out', () => {
    const { root, history } = directory();
    const later = '{"format":9,  "at":"2027-01-01T00:00:00.000Z"}';
    const cut = '{"version":1,"at":';
    history.record('shop', snapshot({}, { commit: 'a1' }));
    const file = path.join(root, 'shop', 'history', 'main.jsonl');
    fs.appendFileSync(file, `${later}\n${cut}\n`);

    history.record('shop', snapshot({}, { commit: 'b2' }));
    history.remove('shop', (line) => line.revision.commit === 'a1');

    const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
    expect(lines.slice(0, 2)).toEqual([later, cut]);
    expect(history.track('shop', 'main').map((line) => line.revision.commit)).toEqual(['b2']);
  });

  it('never deletes a file that holds only lines it cannot read', () => {
    const { root, history } = directory();
    const file = path.join(root, 'shop', 'history', 'main.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{"format":9}\n');

    history.remove('shop', () => true);

    expect(fs.readFileSync(file, 'utf8')).toBe('{"format":9}\n');
  });

  it('keeps the more recent measure of a commit when an older one comes after it', () => {
    const { history } = directory();
    history.record('shop', snapshot({ at: '2026-10-06T11:00:00.000Z', measures: { scenarios: 17, semanticPercent: 80 } }));

    const kept = history.record('shop', snapshot({ at: '2026-10-06T10:00:00.000Z', measures: { scenarios: 16, semanticPercent: 80 } }));

    expect(kept).toBe(false);
    expect(history.track('shop', 'main').map((line) => line.measures.scenarios)).toEqual([17]);
  });

  it('leaves the former file whole when the new one cannot be written', () => {
    const { root, history } = directory();
    history.record('shop', snapshot({}, { commit: 'a1' }));
    const folder = path.join(root, 'shop', 'history');
    const before = fs.readFileSync(path.join(folder, 'main.jsonl'), 'utf8');
    vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
      throw new Error('the disk is full');
    });

    expect(() => history.record('shop', snapshot({}, { commit: 'b2' }))).toThrow('the disk is full');

    expect(fs.readFileSync(path.join(folder, 'main.jsonl'), 'utf8')).toBe(before);
    expect(fs.readdirSync(folder)).toEqual(['main.jsonl']);
  });

  it('names a track whose first line it cannot read', () => {
    const { root, history } = directory();
    const file = path.join(root, 'shop', 'history', 'main.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `{"format":9}\n${JSON.stringify(snapshot({}, { commit: 'a1' }))}\n`);

    expect(history.tracks('shop')).toEqual(['main']);
  });

  it('adds the lines of several tracks at once, each measured once, and counts them', () => {
    const { history } = directory();
    const line = (commit: string, branch: string, at: string) => {
      const point = snapshot({ at }, { commit, branch });
      return { text: JSON.stringify(point), snapshot: point };
    };

    const added = history.bring('shop', [line('a1', 'main', '2026-10-06T10:00:00.000Z'), line('b2', 'returns', '2026-10-06T10:00:00.000Z'), line('a1', 'main', '2026-10-06T09:00:00.000Z')]);

    expect(added).toBe(2);
    expect([history.track('shop', 'main').length, history.track('shop', 'returns').length]).toEqual([1, 1]);
  });

  it('keeps apart the curves of two branches whose names look alike', () => {
    const { history } = directory();
    history.record('shop', snapshot({}, { commit: 'a1', branch: 'feat/x' }));
    history.record('shop', snapshot({}, { commit: 'b2', branch: 'feat-x' }));

    expect(history.tracks('shop')).toEqual(['feat-x', 'feat/x']);
    expect(['feat/x', 'feat-x'].map((track) => history.track('shop', track).map((point) => point.revision.commit))).toEqual([['a1'], ['b2']]);
  });

  // A store of format 1 filed both under feat-x.
  // Merged fast-forward, a branch leaves its commit to main: both measured it.
  it('keeps the point of a branch when main measures the same commit', () => {
    const { history } = directory();
    history.record('shop', snapshot({ at: '2026-10-06T10:00:00.000Z' }, { branch: 'feat/refund', commit: 'a1' }));

    history.record('shop', snapshot({ at: '2026-10-06T11:00:00.000Z' }, { branch: 'main', commit: 'a1' }));

    expect(history.tracks('shop')).toEqual(['feat/refund', 'main']);
  });

  it('loses no point when it is interrupted as a measure leaves the file two branches shared', () => {
    const { root, history } = directory();
    const shared = path.join(root, 'shop', 'history', 'feat-x.jsonl');
    fs.mkdirSync(path.dirname(shared), { recursive: true });
    fs.writeFileSync(shared, `${JSON.stringify(snapshot({ at: '2026-10-06T10:00:00.000Z' }, { branch: 'feat/x', commit: 'a1' }))}\n${JSON.stringify(snapshot({}, { branch: 'feat-x', commit: 'b2' }))}\n`);
    const rename = fs.renameSync;
    const failing = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (to === shared) throw new Error('interrupted');
      rename(from, to);
    });

    expect(() => history.record('shop', snapshot({ at: '2026-10-06T11:00:00.000Z' }, { branch: 'feat/x', commit: 'a1' }))).toThrow('interrupted');

    failing.mockRestore();
    expect(history.track('shop', 'feat/x').at(-1)?.at).toBe('2026-10-06T11:00:00.000Z');
    expect(history.track('shop', 'feat-x')).toHaveLength(1);
  });

  it('reads apart two branches a former version wrote in one file, and measures one again without touching the other', () => {
    const { root, history } = directory();
    const shared = path.join(root, 'shop', 'history', 'feat-x.jsonl');
    const [slash, dash] = [snapshot({}, { commit: 'a1', branch: 'feat/x' }), snapshot({}, { commit: 'b2', branch: 'feat-x' })].map((point) => JSON.stringify(point));
    fs.mkdirSync(path.dirname(shared), { recursive: true });
    fs.writeFileSync(shared, `${slash}\n${dash}\n`);

    expect(history.track('shop', 'feat/x').map((point) => point.revision.commit)).toEqual(['a1']);
    expect(fs.readFileSync(shared, 'utf8')).toBe(`${slash}\n${dash}\n`);

    history.record('shop', snapshot({ at: '2026-10-08T10:00:00.000Z' }, { commit: 'a1', branch: 'feat/x' }));

    expect(history.track('shop', 'feat/x').map((point) => point.at)).toEqual(['2026-10-08T10:00:00.000Z']);
    expect(fs.readFileSync(shared, 'utf8')).toBe(`${dash}\n`);
  });
});
