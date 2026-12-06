import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { StackLock, withStackLock } from '../../src/stack-lock.ts';

let directory: string;
const now = () => new Date('2026-10-10T18:00:00Z');

beforeEach(() => {
  directory = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stack-lock-')), 'lock');
});

afterEach(() => {
  fs.rmSync(path.dirname(directory), { recursive: true, force: true });
});

describe('the demo-shop stack lock', () => {
  it('is taken by the first run, and tells the second who holds it', () => {
    const lock = new StackLock(directory, { now, isAlive: () => true });

    expect(lock.tryAcquire('report tool', 'test:report', 101)).toEqual({ acquired: true });
    expect(lock.tryAcquire('classic TI', 'ti:classic', 202)).toEqual({
      heldBy: { holder: 'report tool', command: 'test:report', since: '2026-10-10T18:00:00.000Z', pid: 101 },
    });
  });

  it('is given back only by the process that holds it', () => {
    const lock = new StackLock(directory, { now, isAlive: () => true });
    lock.tryAcquire('report tool', 'test:report', 101);

    lock.release(202);
    expect(lock.holder()?.pid).toBe(101);
    lock.release(101);
    expect(lock.holder()).toBeUndefined();
  });

  it('is taken over from a holder whose process ended', () => {
    const lock = new StackLock(directory, { now, isAlive: (pid) => pid !== 101 });
    lock.tryAcquire('report tool', 'test:report', 101);

    expect(lock.tryAcquire('classic TI', 'ti:classic', 202)).toEqual({ acquired: true });
    expect(lock.holder()?.holder).toBe('classic TI');
  });
});

describe('a run that holds the stack', () => {
  const waiting = (told: string[] = []) => ({ pollMs: 1, giveUpAfterMs: 50, onWait: (holder: { holder: string }) => void told.push(holder.holder) });

  it('runs once the stack is free, and gives it back even when the run fails', () => {
    const lock = new StackLock(directory);

    expect(() => withStackLock(lock, 'report tool', 'test:report', waiting(), () => { throw new Error('failed'); })).toThrow('failed');
    expect(lock.holder()).toBeUndefined();
    expect(withStackLock(lock, 'report tool', 'test:report', waiting(), () => 'played')).toBe('played');
  });

  it('says once who holds the stack, then gives up after its wait', () => {
    const held = new StackLock(directory, { isAlive: () => true });
    held.tryAcquire('classic TI', 'ti:classic', 202);
    const told: string[] = [];

    expect(() => withStackLock(new StackLock(directory, { isAlive: () => true }), 'report tool', 'test:report', waiting(told), () => 'played')).toThrow(
      'The demo-shop stack is still held by classic TI',
    );
    expect(told).toEqual(['classic TI']);
  });
});
