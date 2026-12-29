import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readServerAccess, removeServerAccess, writeForItsOwner, writeServerAccess } from '../../../../src/entry-points/server/access/server-access-file';

const RECORD = { protocol: 1, port: 4242, pid: 7, token: 'the-token' };
const onPosix = it.skipIf(process.platform === 'win32');

describe('the file a server leaves for the commands of its user', () => {
  let folder: string;
  let file: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'server-access-'));
    file = path.join(folder, 'state', 'server-4242.json');
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  const written = (content: string, mode = 0o600): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    fs.chmodSync(file, mode);
  };

  it('gives back what the server wrote, its folder made on the way', () => {
    writeServerAccess(file, RECORD);

    expect(readServerAccess(file, 4242)).toEqual(RECORD);
    expect(fs.readdirSync(path.dirname(file))).toEqual(['server-4242.json']);
  });

  onPosix('is written for its owner only', () => {
    writeServerAccess(file, RECORD);

    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  onPosix('replaces a symbolic link planted at its place, its target untouched', () => {
    const victim = path.join(folder, 'victim');
    fs.writeFileSync(victim, 'precious');
    fs.mkdirSync(path.dirname(file));
    fs.symlinkSync(victim, file);

    writeServerAccess(file, RECORD);

    expect(fs.lstatSync(file).isFile()).toBe(true);
    expect(fs.readFileSync(victim, 'utf8')).toBe('precious');
  });

  onPosix('is not written through a link planted at its temporary name', () => {
    const victim = path.join(folder, 'victim');
    fs.writeFileSync(victim, 'precious');
    fs.mkdirSync(path.dirname(file));
    fs.symlinkSync(victim, `${file}.aside`);

    expect(() => writeForItsOwner(file, 'content', 'aside')).toThrow();
    expect(fs.readFileSync(victim, 'utf8')).toBe('precious');
  });

  onPosix('is believed by no one when others can read it', () => {
    written(JSON.stringify(RECORD), 0o644);

    expect(readServerAccess(file, 4242)).toBeUndefined();
  });

  onPosix('is believed by no one when it is a link, or a folder', () => {
    written(JSON.stringify(RECORD));
    const link = path.join(folder, 'link.json');
    fs.symlinkSync(file, link);

    expect(readServerAccess(link, 4242)).toBeUndefined();
    expect(readServerAccess(folder, 4242)).toBeUndefined();
  });

  it('is believed by no one when another account owns it', () => {
    written(JSON.stringify(RECORD));

    expect(readServerAccess(file, 4242, { platform: 'linux', uid: -1 })).toBeUndefined();
  });

  it('is judged on no permission on Windows, where the folder of the user protects it', () => {
    written(JSON.stringify(RECORD), 0o666);

    expect(readServerAccess(file, 4242, { platform: 'win32', uid: undefined })).toEqual(RECORD);
  });

  it.each([
    ['cut short', '{"protocol":1,"po'],
    ['null', 'null'],
    ['of another port', JSON.stringify({ ...RECORD, port: 4243 })],
    ['without a token', JSON.stringify({ ...RECORD, token: '' })],
    ['without a protocol', JSON.stringify({ port: 4242, token: 'the-token' })],
  ])('says nothing when it is %s', (_, content) => {
    written(content);

    expect(readServerAccess(file, 4242)).toBeUndefined();
  });

  it('is removed by its server, and left when another took its place', () => {
    writeServerAccess(file, RECORD);

    removeServerAccess(file, 4242, 'the-token-of-another');
    expect(fs.existsSync(file)).toBe(true);
    removeServerAccess(file, 4242, 'the-token');
    expect(fs.existsSync(file)).toBe(false);
  });
});
