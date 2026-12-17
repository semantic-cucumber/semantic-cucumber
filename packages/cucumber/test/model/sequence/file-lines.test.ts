import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { linesOfFile } from '../../../src/model/sequence/file-lines';

describe('the lines of a file', () => {
  let folder: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'file-lines-'));
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('are read whatever the size of the pieces read, a character on several bytes included', () => {
    const file = path.join(folder, 'trace.ndjson');
    fs.writeFileSync(file, 'première ligne\n\nla commande « mug-blue »\nla dernière, sans fin de ligne');

    expect([...linesOfFile(file, 5)]).toEqual(['première ligne', '', 'la commande « mug-blue »', 'la dernière, sans fin de ligne']);
  });

  it('end with the last line ended, and are none in an empty file', () => {
    const file = path.join(folder, 'trace.ndjson');
    fs.writeFileSync(file, 'une ligne\n');
    expect([...linesOfFile(file)]).toEqual(['une ligne']);

    fs.writeFileSync(file, '');
    expect([...linesOfFile(file)]).toEqual([]);
  });
});
