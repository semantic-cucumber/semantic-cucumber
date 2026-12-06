import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { snapshotOf } from './file-snapshot';

describe('the files a case writes', () => {
  it('are put back as they were once the case is played: an existing file keeps its text, a new one is removed', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-snapshot-'));
    const existing = path.join(directory, 'legacy.steps.ts');
    const created = path.join(directory, 'passage', 'new.steps.ts');
    fs.writeFileSync(existing, 'plain');
    const snapshot = snapshotOf([existing, created]);
    fs.writeFileSync(existing, 'migrated');
    fs.mkdirSync(path.dirname(created));
    fs.writeFileSync(created, 'generated');

    snapshot.restore();

    expect([fs.readFileSync(existing, 'utf8'), fs.existsSync(created)]).toEqual(['plain', false]);
  });
});
