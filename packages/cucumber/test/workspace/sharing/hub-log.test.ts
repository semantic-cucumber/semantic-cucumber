import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HubLog } from '../../../src/workspace/sharing/hub-log';
import { HubMemory } from '../../../src/workspace/sharing/hub-memory';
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

describe('what this machine keeps of a repository reached with credentials', () => {
  it('is found again by its address, and holds none of them', () => {
    const reached = 'https://agent:s3cr3t@host/team/results.git';

    HubLog.publications(root).record(reached, new Date('2026-10-07T10:00:00Z'));
    new HubMemory(root).remember(reached, { head: 'abc' });

    expect(HubLog.publications(root).lastAt(reached)).toEqual(new Date('2026-10-07T10:00:00Z'));
    expect(new HubMemory(root).of(reached)).toEqual({ head: 'abc' });
    const kept = ['published.json', 'known-heads.json'].map((file) => fs.readFileSync(path.join(root, file), 'utf8'));
    expect(kept.map((text) => [text.includes('host/team/results.git'), text.includes('s3cr3t')])).toEqual([[true, false], [true, false]]);
  });

  it('is remembered from what an earlier version kept under the address with its credentials', () => {
    fs.writeFileSync(path.join(root, 'known-heads.json'), JSON.stringify({ 'https://agent:s3cr3t@host/team/results.git': { head: 'abc' } }));

    expect(new HubMemory(root).of('https://host/team/results.git')).toEqual({ head: 'abc' });
  });

  it('loses, at the next exchange, the address an earlier version kept with its credentials', () => {
    fs.writeFileSync(path.join(root, 'published.json'), JSON.stringify({ 'https://agent:s3cr3t@host/team/results.git': '2026-10-07T10:00:00.000Z' }));

    expect(HubLog.publications(root).lastAt('https://host/team/results.git')).toEqual(new Date('2026-10-07T10:00:00Z'));
    HubLog.publications(root).record('git@a:x.git', new Date('2026-10-08T10:00:00Z'));

    expect(Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'published.json'), 'utf8')))).toEqual(['https://host/team/results.git', 'git@a:x.git']);
  });
});
