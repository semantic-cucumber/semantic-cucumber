import fs from 'node:fs';
import path from 'node:path';
import { jsonIn } from '../../support/files/kept-json';
import { numberIn } from '../../support/files/persisted-format';
import { replaceFile } from '../../support/files/replaced-file';
import { RefusedInput } from '../../support/failures/refused-input';
import { writingAlone } from './project-lock';

/**
 * The format of a store, on the machine or shared. A project brings its own version of the library to files the machine,
 * the team and the CI share: a later version that lays them out otherwise raises the number, and this one then leaves
 * them alone.
 */
export const STORE_FORMAT = 2;

const FORMAT_FILE = 'format.json';

/**
 * Whether a later version of the library wrote the store at `root`. A number that cannot be read is taken for one:
 * nothing says this version knows the layout.
 */
export function storeIsNewer(root: string): boolean {
  return fs.existsSync(path.join(root, FORMAT_FILE)) && !((formatOf(root) ?? Infinity) <= STORE_FORMAT);
}

/** Whether a folder says it is a store of a later version, whose layout this one would not recognize. */
export function saysItIsANewerStore(folder: string): boolean {
  return (formatOf(folder) ?? 0) > STORE_FORMAT;
}

/**
 * Makes sure this version may write in the store, and marks it with its format before it writes: an earlier version then
 * leaves it alone. Asked at each write: another version
 * may have taken the store over since it was opened.
 */
export function claimStore(root: string): void {
  if (storeIsNewer(root)) throw new NewerStore(root);
  if (formatOf(root) === STORE_FORMAT) return;
  writingAlone(root, () => {
    if (storeIsNewer(root)) throw new NewerStore(root);
    replaceFile(path.join(root, FORMAT_FILE), `${JSON.stringify({ format: STORE_FORMAT })}\n`);
  });
}

/** Writes in a folder of the store at `root`, claimed again once its turn comes. */
export function writingInStore<Result>(root: string, folder: string, write: () => Result): Result {
  claimStore(root);
  return writingAlone(folder, () => {
    claimStore(root);
    return write();
  });
}

function formatOf(root: string): number | undefined {
  return numberIn(jsonIn(path.join(root, FORMAT_FILE)), 'format');
}

export class NewerStore extends RefusedInput {
  constructor(readonly root: string) {
    super(`A more recent version of semantic-cucumber wrote ${root}.`);
  }
}
