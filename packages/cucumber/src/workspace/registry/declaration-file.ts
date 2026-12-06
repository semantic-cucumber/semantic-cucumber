import { isDeepStrictEqual } from 'node:util';

/** Why a project's file is left as it is: it could not be read, or not changed without touching the rest. */
export class DeclarationFileError extends Error {}

/** The keys the server writes in a project's `semantic-cucumber.json` for the user: its application, its repository. */
export type DeclaredKey = 'application' | 'hub';

/**
 * The text of a `semantic-cucumber.json` that declares `key` as `value` — none, to leave it out.
 * Only that line changes: the order of the keys, the indentation, an array kept on one line stay as the team wrote
 * them, so that the change reads as one line in a review. A file absent is created; an edit that would change
 * anything else, which the reparsed file tells, is refused rather than written. None when nothing is left to
 * declare: an empty file would only be noise in the project.
 */
export function withDeclaration(text: string | undefined, key: DeclaredKey, value: string | undefined): string | undefined {
  if (text === undefined) return value === undefined ? undefined : `{\n  ${line(key, value)}\n}\n`;
  const config = parsed(text);
  const { [key]: _former, ...rest } = config;
  if (value === undefined && Object.keys(rest).length === 0) return undefined;
  const expected = value === undefined ? rest : { ...rest, [key]: value };
  const edited = value === undefined ? withoutDeclaration(text, key) : key in config ? redeclared(text, key, value) : declared(text, key, value, Object.keys(config).length === 0);
  if (!isDeepStrictEqual(parsed(edited), expected)) throw new DeclarationFileError(`its "${key}" is not a line of its own that can be changed alone`);
  return edited;
}

function parsed(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new DeclarationFileError('it is not valid JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new DeclarationFileError('it is not a JSON object');
  return value as Record<string, unknown>;
}

function line(key: DeclaredKey, value: string): string {
  return `"${key}": ${JSON.stringify(value)}`;
}

function valuePattern(key: DeclaredKey): string {
  return String.raw`"${key}"\s*:\s*"(?:[^"\\]|\\.)*"`;
}

function redeclared(text: string, key: DeclaredKey, value: string): string {
  return text.replace(new RegExp(valuePattern(key)), () => line(key, value));
}

/**
 * First among the keys, where a reader of the file meets it: it says what the project is part of — right after the
 * application, which stays first, for any other key.
 */
function declared(text: string, key: DeclaredKey, value: string, empty: boolean): string {
  const application = key === 'application' ? null : new RegExp(String.raw`${valuePattern('application')}[ \t]*,`).exec(text);
  if (application !== null && application !== undefined) {
    const end = application.index + application[0].length;
    const indent = /\n([ \t]*)"application"/.exec(text)?.[1];
    return indent === undefined ? `${text.slice(0, end)} ${line(key, value)},${text.slice(end)}` : `${text.slice(0, end)}\n${indent}${line(key, value)},${text.slice(end)}`;
  }
  const opening = text.indexOf('{');
  if (empty) return `${text.slice(0, opening)}{\n  ${line(key, value)}\n}${text.slice(text.lastIndexOf('}') + 1)}`;
  const head = text.slice(0, opening + 1);
  const body = text.slice(opening + 1);
  // A file written on one line stays on one line.
  const indent = /^[ \t]*\r?\n([ \t]+)"/.exec(body)?.[1];
  return indent === undefined ? `${head} ${line(key, value)}, ${body.trimStart()}` : `${head}\n${indent}${line(key, value)},${body}`;
}

/** The line taken out; when it was the last key, the comma of the one before it goes too. */
function withoutDeclaration(text: string, key: DeclaredKey): string {
  const value = valuePattern(key);
  const declaredLine = new RegExp(String.raw`^[ \t]*${value}[ \t]*(,?)[ \t]*\r?\n`, 'm').exec(text);
  if (declaredLine === null) return text.replace(new RegExp(String.raw`${value}\s*,\s*|\s*,\s*${value}`), '');
  const before = text.slice(0, declaredLine.index);
  const after = text.slice(declaredLine.index + declaredLine[0].length);
  return declaredLine[1] === ',' ? before + after : before.replace(/,(\s*)$/, '$1') + after;
}
