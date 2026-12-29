import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pause } from './pause';

export interface LockTiming {
  /** How long a writer waits for another process to release the lock. */
  readonly waitMs: number;
  /** Past this age, a lock is abandoned even when nothing says its process died. */
  readonly staleMs: number;
}

const heldHere = new Set<string>();

/** An action under a lock may ask for that lock again: it holds it already. */
export function holdingLock<Result>(lock: string, timing: LockTiming, action: () => Result): Result {
  if (heldHere.has(lock)) return action();
  const owner = `${os.hostname()} ${process.pid} ${randomUUID()}`;
  waitFor(lock, owner, timing);
  heldHere.add(lock);
  try {
    return action();
  } finally {
    heldHere.delete(lock);
    release(lock, owner);
  }
}

function waitFor(lock: string, owner: string, { waitMs, staleMs }: LockTiming): void {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const deadline = Date.now() + waitMs;
  while (!take(lock, owner)) {
    if (isAbandoned(lock, staleMs) && freed(lock, owner, staleMs)) continue;
    if (Date.now() >= deadline) throw new Error(`Another process keeps the lock: ${lock}`);
    pause(20);
  }
}

// On Windows, a lock being removed refuses its name with EPERM for a moment.
const TAKEN: ReadonlySet<string | undefined> = new Set(process.platform === 'win32' ? ['EEXIST', 'EISDIR', 'EPERM', 'EBUSY'] : ['EEXIST']);

function take(lock: string, owner: string): boolean {
  try {
    fs.writeFileSync(lock, owner, { flag: 'wx' });
    return true;
  } catch (error) {
    if (!TAKEN.has((error as NodeJS.ErrnoException).code)) throw error;
    return false;
  }
}

/**
 * Removes an abandoned lock, one process at a time. Two that saw it abandoned would otherwise both remove it, the
 * second one taking away the lock the first had just made its own.
 */
function freed(lock: string, owner: string, staleMs: number): boolean {
  const removal = `${lock}.removal`;
  if (!take(removal, owner)) {
    if (isAbandoned(removal, staleMs)) remove(removal);
    return false;
  }
  try {
    if (isAbandoned(lock, staleMs)) remove(lock);
    return true;
  } finally {
    release(removal, owner);
  }
}

// A lock taken over meanwhile belongs to another process.
function release(lock: string, owner: string): void {
  if (ownerOf(lock) !== owner) return;
  try {
    remove(lock);
  } catch {
    // The action is done: a lock left behind is taken over, and must not turn it into a failure.
  }
}

/** A file, or the empty folder earlier versions made: anything else is not a lock, and stays. */
function remove(lock: string): void {
  if (fs.statSync(lock, { throwIfNoEntry: false })?.isDirectory() === true) fs.rmdirSync(lock);
  else fs.rmSync(lock, { force: true });
}

function isAbandoned(lock: string, staleMs: number): boolean {
  try {
    return Date.now() - fs.statSync(lock).mtimeMs > staleMs || isDead(ownerOf(lock));
  } catch {
    return false;
  }
}

function ownerOf(lock: string): string | undefined {
  try {
    return fs.readFileSync(lock, 'utf8');
  } catch {
    return undefined;
  }
}

/** Only a process of this machine can be told dead: the folder may be shared by several. */
function isDead(owner: string | undefined): boolean {
  const [host, pid] = owner?.split(' ') ?? [];
  if (host !== os.hostname() || !/^\d+$/.test(pid ?? '')) return false;
  try {
    process.kill(Number(pid), 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}
