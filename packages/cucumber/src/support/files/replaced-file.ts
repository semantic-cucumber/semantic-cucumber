import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pause } from './pause';

/** Renamed into place: a reader never sees a half-written file, and an interrupted write leaves the former one. */
export function replaceFile(file: string, content: string): void {
  replacing(file, (aside) => fs.writeFileSync(aside, content));
}

export function replaceByCopy(source: string, file: string): void {
  replacing(file, (aside) => fs.copyFileSync(source, aside));
}

function replacing(file: string, write: (aside: string) => void): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const aside = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    write(aside);
    renameOver(aside, file);
  } catch (error) {
    fs.rmSync(aside, { force: true });
    throw error;
  }
}

// Windows refuses the rename while a reader or an antivirus holds the file open, for a moment.
const HELD_OPEN: ReadonlySet<string | undefined> = new Set(process.platform === 'win32' ? ['EPERM', 'EACCES', 'EBUSY'] : []);

function renameOver(aside: string, file: string): void {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return fs.renameSync(aside, file);
    } catch (error) {
      if (attempt === 10 || !HELD_OPEN.has((error as NodeJS.ErrnoException).code)) throw error;
      pause(30);
    }
  }
}
