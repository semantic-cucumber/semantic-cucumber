import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HubLog } from '../../../src/workspace/sharing/hub-log';
import { scratch } from './hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("when this machine last exchanged with each repository", () => {
  it('remembers publications and fetches apart, repository by repository', () => {
    HubLog.publications(root).record('git@a:x.git', new Date('2026-10-07T10:00:00Z'));
    HubLog.fetches(root).record('git@a:x.git', new Date('2026-10-07T11:00:00Z'));

    expect(HubLog.publications(root).lastAt('git@a:x.git')).toEqual(new Date('2026-10-07T10:00:00Z'));
    expect(HubLog.fetches(root).lastAt('git@a:x.git')).toEqual(new Date('2026-10-07T11:00:00Z'));
    expect(HubLog.fetches(root).lastAt('git@b:y.git')).toBeUndefined();
  });
});
