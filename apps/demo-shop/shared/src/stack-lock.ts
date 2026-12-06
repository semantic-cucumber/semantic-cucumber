import fs from 'node:fs';
import path from 'node:path';

/** Who holds the demo-shop stack, and since when: what a waiting run tells its developer. */
export interface StackHolder {
  readonly holder: string;
  readonly command: string;
  readonly since: string;
  readonly pid: number;
}

export interface StackLockOptions {
  /** Whether a process still runs; a holder whose process ended left the lock behind and loses it. */
  readonly isAlive?: (pid: number) => boolean;
  readonly now?: () => Date;
}

/**
 * The demo-shop stack runs on fixed ports and is torn down at the end of every run: two runs at once break each
 * other. The lock is a directory, created atomically, holding who took it.
 */
export class StackLock {
  private readonly directory: string;
  private readonly isAlive: (pid: number) => boolean;
  private readonly now: () => Date;

  constructor(directory: string, options: StackLockOptions = {}) {
    this.directory = directory;
    this.isAlive = options.isAlive ?? processIsAlive;
    this.now = options.now ?? (() => new Date());
  }

  /** Takes the lock, or says who holds it. A lock whose holder died is taken over. */
  tryAcquire(holder: string, command: string, pid = process.pid): { readonly acquired: true } | { readonly heldBy: StackHolder } {
    const current = this.holder();
    if (current !== undefined && !this.isAlive(current.pid)) this.forget();
    try {
      fs.mkdirSync(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const held = this.holder();
      // Taken and released between the two reads: the next try will tell.
      return held === undefined ? this.tryAcquire(holder, command, pid) : { heldBy: held };
    }
    const taken: StackHolder = { holder, command, since: this.now().toISOString(), pid };
    fs.writeFileSync(path.join(this.directory, 'holder.json'), `${JSON.stringify(taken, null, 2)}\n`);
    return { acquired: true };
  }

  /** Gives the lock back, only if this process holds it. */
  release(pid = process.pid): void {
    if (this.holder()?.pid === pid) this.forget();
  }

  holder(): StackHolder | undefined {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.directory, 'holder.json'), 'utf8')) as StackHolder;
    } catch {
      return undefined;
    }
  }

  private forget(): void {
    fs.rmSync(this.directory, { recursive: true, force: true });
  }
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists, it belongs to someone else.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Where the demo-shop stack's lock lives: beside the compose file, out of git. */
export const DEMO_SHOP_STACK_LOCK = path.resolve(import.meta.dirname, '../../.stack-lock');

/** How long a waiting run says nothing, then tells who holds the stack, until it gives up. */
export interface Waiting {
  readonly pollMs: number;
  readonly giveUpAfterMs: number;
  readonly onWait: (holder: StackHolder) => void;
}

/** Holds the stack while `run` runs, waiting for it first; the lock is given back however `run` ends. */
export function withStackLock<T>(lock: StackLock, holder: string, command: string, waiting: Waiting, run: () => T): T {
  const started = Date.now();
  let told: string | undefined;
  for (;;) {
    const attempt = lock.tryAcquire(holder, command);
    if ('acquired' in attempt) break;
    if (told !== attempt.heldBy.since) {
      waiting.onWait(attempt.heldBy);
      told = attempt.heldBy.since;
    }
    if (Date.now() - started > waiting.giveUpAfterMs) {
      throw new Error(`The demo-shop stack is still held by ${attempt.heldBy.holder} (${attempt.heldBy.command}, since ${attempt.heldBy.since}).`);
    }
    sleepSynchronously(waiting.pollMs);
  }
  try {
    return run();
  } finally {
    lock.release();
  }
}

function sleepSynchronously(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}
