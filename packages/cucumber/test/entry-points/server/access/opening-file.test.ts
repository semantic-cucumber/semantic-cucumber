import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openThrough } from '../../../../src/entry-points/server/access/opening-file';

const ADDRESS = 'http://localhost:4242/open?to=/#the-ticket';
let folder: string;
let opened: string[];
const open = (target: string): void => void opened.push(target);

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'opening-file-'));
  opened = [];
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('sending the browser to an address that holds a ticket', () => {
  it('opens a file only the user reads, which leads to the address', () => {
    const file = path.join(folder, 'opening.html');

    openThrough(file, ADDRESS, open, 'darwin');

    expect(opened).toEqual([file]);
    expect(fs.readFileSync(file, 'utf8')).toContain(JSON.stringify(ADDRESS));
  });

  it('opens the address itself on Windows, which hides the command line of a process from other accounts', () => {
    openThrough(path.join(folder, 'opening.html'), ADDRESS, open, 'win32');

    expect(opened).toEqual([ADDRESS]);
  });

  it('opens nothing and fails nothing when the file cannot be written', () => {
    const blocked = path.join(folder, 'taken');
    fs.writeFileSync(blocked, '');

    expect(() => openThrough(path.join(blocked, 'opening.html'), ADDRESS, open, 'linux')).not.toThrow();
    expect(opened).toEqual([]);
  });
});
