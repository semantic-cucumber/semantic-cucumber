import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HistoryDirectory } from '../../../src/workspace/history/history-directory';
import { snapshot } from './history-fixtures';

const POINTS = 50;
const HISTORY_DIRECTORY = path.resolve('packages/cucumber/src/workspace/history/history-directory.ts');
let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'concurrent-records-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

/** Another process that records its points one after the other, as a run that ends would. */
function recordingProcess(name: string): Promise<unknown> {
  const points = Array.from({ length: POINTS }, (_, index) => snapshot({}, { commit: `${name}-${index}` }));
  const script = path.join(root, `${name}.mts`);
  fs.writeFileSync(
    script,
    `import { HistoryDirectory } from ${JSON.stringify(HISTORY_DIRECTORY)};
const history = new HistoryDirectory(${JSON.stringify(path.join(root, 'projects'))});
for (const point of ${JSON.stringify(points)}) history.record('shop', point);`,
  );
  return promisify(execFile)(process.execPath, ['--import', 'tsx', script], { cwd: process.cwd() });
}

describe('two processes that record in the history of one project at once', () => {
  it('both keep all their points', async () => {
    await Promise.all([recordingProcess('terminal'), recordingProcess('editor')]);

    expect(new HistoryDirectory(path.join(root, 'projects')).track('shop', 'main')).toHaveLength(2 * POINTS);
  }, 60_000);
});
