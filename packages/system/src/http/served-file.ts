import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';

export interface ServedFile {
  readonly name: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

// A journal keeps no bytes: a run would carry every image a suite serves.
export interface ServedFileFacts {
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
}

export interface ServedFileOptions {
  readonly contentType?: string;
}

const CONTENT_TYPE_OF_EXTENSION: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
  '.html': 'text/html',
};

export function contentTypeOfFileName(name: string): string | undefined {
  return CONTENT_TYPE_OF_EXTENSION[extname(name).toLowerCase()];
}

// Read when the mock is placed: a missing file fails the `Given` that names it, not a `Then` further on. An unknown
// extension is refused rather than served as `application/octet-stream`, which would break an image without a word.
export function servedFileFrom(name: string, options: ServedFileOptions = {}, root: string = process.cwd()): ServedFile {
  const contentType = options.contentType ?? contentTypeOfFileName(name);
  if (contentType === undefined) {
    throw new Error(
      `The mock cannot tell the type of ${name} from its extension. Give it: succeedsWithFile(200, '${name}', { contentType: '…' }).`,
    );
  }
  const path = resolve(root, name);
  if (!existsSync(path)) throw new Error(`The mock serves ${name}, which does not exist under ${root}.`);
  return { name, contentType, bytes: new Uint8Array(readFileSync(path)) };
}

export function factsOfServedFile(file: ServedFile): ServedFileFacts {
  return { name: file.name, contentType: file.contentType, size: file.bytes.length };
}
