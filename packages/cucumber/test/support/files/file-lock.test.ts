import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { holdingLock } from '../../../src/support/files/file-lock';

let folder: string;
let lock: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'file-lock-'));
  lock = path.join(folder, 'shop', '.lock');
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

const ANOTHER = `${os.hostname()} ${process.pid} another`;

function heldByAnother(staleSince: number, owner = ANOTHER): void {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, owner);
  const taken = new Date(Date.now() - staleSince);
  fs.utimesSync(lock, taken, taken);
}

describe('a lock between processes', () => {
  it('is held during the action, then released, its answer given', () => {
    expect(holdingLock(lock, { waitMs: 0, staleMs: 1000 }, () => fs.existsSync(lock))).toBe(true);
    expect(fs.existsSync(lock)).toBe(false);
  });

  it('is released when the action fails', () => {
    expect(() => holdingLock(lock, { waitMs: 0, staleMs: 1000 }, () => { throw new Error('failed'); })).toThrow('failed');
    expect(fs.existsSync(lock)).toBe(false);
  });

  it('is waited for, then given up, its holder untouched', () => {
    heldByAnother(0);
    let acted = false;

    expect(() => holdingLock(lock, { waitMs: 50, staleMs: 60_000 }, () => (acted = true))).toThrow(lock);
    expect([acted, fs.existsSync(lock)]).toEqual([false, true]);
  });

  it('is taken over once its holder died with it', () => {
    heldByAnother(20_000);

    expect(holdingLock(lock, { waitMs: 50, staleMs: 10_000 }, () => 'done')).toBe('done');
  });

  it('is taken over at once from a process of this machine that died, whatever its age', () => {
    const { pid } = spawnSync(process.execPath, ['--version']);
    heldByAnother(0, `${os.hostname()} ${pid} dead`);

    expect(holdingLock(lock, { waitMs: 0, staleMs: 60_000 }, () => 'done')).toBe('done');
  });

  it('is waited for when its process runs on another machine, which cannot be asked', () => {
    heldByAnother(0, 'another-machine 999999 alive');

    expect(() => holdingLock(lock, { waitMs: 50, staleMs: 60_000 }, () => 'done')).toThrow(lock);
  });

  // An action longer than the delay loses its lock: releasing it would then open the folder to a third process.
  it('stays with the process that took it over from this one', () => {
    holdingLock(lock, { waitMs: 0, staleMs: 1000 }, () => fs.writeFileSync(lock, ANOTHER));

    expect(fs.readFileSync(lock, 'utf8')).toBe(ANOTHER);
  });

  it('is left alone while another process removes it', () => {
    heldByAnother(20_000);
    fs.writeFileSync(`${lock}.removal`, ANOTHER);

    expect(() => holdingLock(lock, { waitMs: 50, staleMs: 10_000 }, () => 'done')).toThrow(lock);
    expect(fs.readFileSync(lock, 'utf8')).toBe(ANOTHER);
  });

  it('is taken over from an earlier version, which made it a folder', () => {
    fs.mkdirSync(lock, { recursive: true });
    fs.utimesSync(lock, new Date(0), new Date(0));

    expect(holdingLock(lock, { waitMs: 50, staleMs: 10_000 }, () => 'done')).toBe('done');
  });

  it('is held already by an action it runs, which may ask for it again', () => {
    expect(holdingLock(lock, { waitMs: 0, staleMs: 1000 }, () => holdingLock(lock, { waitMs: 0, staleMs: 1000 }, () => fs.existsSync(lock)))).toBe(true);
    expect(fs.existsSync(lock)).toBe(false);
  });
});
