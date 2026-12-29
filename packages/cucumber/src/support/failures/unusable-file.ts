// Node's own code for a folder `fs.rmSync` was given in place of a file.
const FOLDER_IN_PLACE_OF_A_FILE = 'ERR_FS_EISDIR';
const CODES = ['EACCES', 'EPERM', 'EEXIST', 'ENOTDIR', 'EISDIR', 'EROFS', FOLDER_IN_PLACE_OF_A_FILE] as const;

/** A file or a folder the library could not read or write as the disk stands: for the user to change. */
export interface UnusableFile {
  readonly code: (typeof CODES)[number];
  readonly path: string;
}

export function isUnusableFile(error: unknown): error is UnusableFile {
  const { code, path } = (error ?? {}) as { readonly code?: unknown; readonly path?: unknown };
  return typeof path === 'string' && CODES.some((known) => known === code);
}

const OUT_OF_ROOM = ['ENOSPC', 'EDQUOT', 'EMFILE'] as const;

/** The machine has no room left for what the library writes. Its error may name no file: a write knows its descriptor only. */
export function outOfRoomCodeOf(error: unknown): (typeof OUT_OF_ROOM)[number] | undefined {
  const { code } = (error ?? {}) as { readonly code?: unknown };
  return OUT_OF_ROOM.find((known) => known === code);
}
