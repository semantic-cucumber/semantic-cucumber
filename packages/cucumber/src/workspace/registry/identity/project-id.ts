import { randomInt } from 'node:crypto';
import { storeIdOf } from '../../history/project-store';

/** The id of a project that says none: the one its name gives. */
export function idDerivedFrom(name: string): string {
  return storeIdOf(name);
}

/** Whether a value read from a file can name a project's folder and its address, as it stands. */
export function isProjectId(value: unknown): value is string {
  return typeof value === 'string' && storeIdOf(value) === value;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const LETTERS_AND_DIGITS = `${LETTERS}0123456789`;
const DRAWN_LENGTH = 12;

// Lowercase alone: it names a folder, and macOS and Windows take two cases for one.
export function drawnId(): string {
  return Array.from({ length: DRAWN_LENGTH }, (_, index) => {
    const among = index === 0 ? LETTERS : LETTERS_AND_DIGITS;
    return among[randomInt(among.length)];
  }).join('');
}
