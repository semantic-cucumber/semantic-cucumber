import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** What a server leaves for the user's commands: the proof that they are the same user is that they can read it. */
export interface ServerAccessRecord {
  readonly protocol: number;
  readonly port: number;
  readonly pid: number;
  readonly token: string;
}

const OWNER_ONLY = 0o600;
const READABLE_BY_OTHERS = 0o077;

export function writeServerAccess(file: string, record: ServerAccessRecord): void {
  writeForItsOwner(file, JSON.stringify(record));
}

/** Written aside then moved: a link planted at the place of the file is replaced, never followed. */
export function writeForItsOwner(file: string, content: string, asideName: string = randomBytes(8).toString('hex')): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const aside = `${file}.${asideName}`;
  const descriptor = fs.openSync(aside, 'wx', OWNER_ONLY);
  try {
    fs.writeFileSync(descriptor, content);
  } finally {
    fs.closeSync(descriptor);
  }
  fs.renameSync(aside, file);
}

export interface FileReader {
  readonly platform: NodeJS.Platform;
  /** The account that reads, where the system has one. */
  readonly uid: number | undefined;
}

const THIS_READER: FileReader = { platform: process.platform, uid: process.getuid?.() };

/** None unless the file is the user's own and no one else's: any other may have been left there to be believed. */
export function readServerAccess(file: string, port: number, reader: FileReader = THIS_READER): ServerAccessRecord | undefined {
  try {
    if (!belongsToTheReader(fs.lstatSync(file), reader)) return undefined;
    const record = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ServerAccessRecord> | null;
    return record !== null && record.port === port && typeof record.token === 'string' && record.token !== '' && typeof record.protocol === 'number'
      ? (record as ServerAccessRecord)
      : undefined;
  } catch {
    return undefined;
  }
}

// Windows gives every file the same mode: there, the rights of the user's own folder protect it.
function belongsToTheReader(stats: fs.Stats, { platform, uid }: FileReader): boolean {
  if (!stats.isFile()) return false;
  return platform === 'win32' || ((stats.mode & READABLE_BY_OTHERS) === 0 && stats.uid === uid);
}

/** Left alone when another server took its place on the port since. */
export function removeServerAccess(file: string, port: number, token: string): void {
  if (readServerAccess(file, port)?.token === token) fs.rmSync(file, { force: true });
}
