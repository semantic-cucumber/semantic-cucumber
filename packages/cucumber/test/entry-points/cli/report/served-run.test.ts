import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { servedRunOf } from '../../../../src/entry-points/cli/report/served-run';

const evening = new Date('2026-10-24T19:28:00Z');
const later = new Date('2026-10-24T21:05:00Z');
const playedAtOf = (at: Date): string => at.toISOString();

/** A run's files whose model counts `passed` green scenarios of `total`. */
function runFiles(passed: number, total: number): { model: string; run: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'served-run-'));
  const files = { model: path.join(dir, 'shop.model.json'), run: path.join(dir, 'semantic-exec.json') };
  fs.writeFileSync(files.model, JSON.stringify({ execution: { summary: { passed, failed: total - passed, total, durationMs: 10 } } }));
  fs.writeFileSync(files.run, JSON.stringify({ version: 1, runs: [] }));
  return files;
}

describe('the run a served report announces', () => {
  it('names the last complete run the store kept, and the partial run of the clone played since', () => {
    const clone = runFiles(1, 1);
    const kept = { ...runFiles(210, 211), at: evening };

    const announced = servedRunOf({ complete: kept, partial: { files: clone, played: { played: 3, total: 211 }, at: later } }, clone.run, playedAtOf);

    expect(announced).toEqual({ playedAt: evening.toISOString(), passed: 210, total: 211, partialSince: { played: 3, total: 211, playedAt: later.toISOString() } });
  });

  it('names the run the store kept when the page shows it over an older run of the clone', () => {
    const clone = runFiles(1, 2);
    const kept = { ...runFiles(2, 2), at: later };

    expect(servedRunOf({ complete: kept }, clone.run, playedAtOf)).toEqual({ playedAt: later.toISOString(), passed: 2, total: 2 });
  });

  it('leaves the line to the clone run file when the page shows that run', () => {
    const clone = runFiles(2, 2);

    expect(servedRunOf({ complete: clone }, clone.run, playedAtOf)).toBeUndefined();
  });
});
