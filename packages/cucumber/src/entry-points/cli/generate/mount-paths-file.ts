import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { RUN_CONFIG_FILE } from '../../../model/sequence/sequence-diagnosis-reader';
import { declaresMountPath, MountPathError, mountPathProblem, normalizedMountPath } from '../../../authoring/planning/mount-path';
import type { FileWrite } from '../../../authoring/planning/plan';

type Configuration = Record<string, unknown>;

export type MountPointsFileProblem = { readonly kind: 'notJson' | 'notAJsonObject' } | { readonly kind: 'memberNotAnObject'; readonly member: string };

export class MountPointsFileError extends Error {
  constructor(
    readonly file: string,
    readonly problem: MountPointsFileProblem,
  ) {
    super(`${file} cannot hold the paths of the APIs: ${problem.kind}.`);
    this.name = 'MountPointsFileError';
  }
}

const MEMBERS_PATH = ['mocks', 'mountPoints'] as const;

// Only the members added change: the rest of the file is the person's, kept as written, its layout included.
export function planMountPaths(projectRoot: string, paths: Readonly<Record<string, string>>): FileWrite | undefined {
  if (Object.values(paths).every((typed) => normalizedMountPath(typed) === '')) return undefined;
  const file = path.join(projectRoot, RUN_CONFIG_FILE);
  const exists = fs.existsSync(file);
  const text = exists ? fs.readFileSync(file, 'utf8') : '{}\n';
  const configuration = readConfiguration(file, text);
  const added = pathsToAdd(declaredMountPoints(configuration), paths);
  if (Object.keys(added).length === 0) return undefined;

  const content = exists ? withMountPointsAdded(text, configuration, added) : `{\n${block([...MEMBERS_PATH], added, '  ', '  ')}\n}\n`;
  if (!isDeepStrictEqual(readConfiguration(file, content), withMountPoints(configuration, added))) {
    throw new Error(`${file}: its "mocks.mountPoints" cannot be added to alone, write the paths there by hand.`);
  }
  return { file, content, created: !exists };
}

export function mountPointsDeclaredIn(projectRoot: string): Record<string, string> {
  const file = path.join(projectRoot, RUN_CONFIG_FILE);
  return fs.existsSync(file) ? declaredMountPoints(readConfiguration(file, fs.readFileSync(file, 'utf8'))) : {};
}

function readConfiguration(file: string, text: string): Configuration {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new MountPointsFileError(file, { kind: 'notJson' });
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new MountPointsFileError(file, { kind: 'notAJsonObject' });
  refuseNonObjectMembers(file, parsed as Configuration);
  return parsed as Configuration;
}

// A member appended beside one that is not an object would be a second key of that name, which JSON.parse hides.
function refuseNonObjectMembers(file: string, configuration: Configuration): void {
  MEMBERS_PATH.forEach((key, index) => {
    const parent = index === 0 ? configuration : objectAt(configuration, MEMBERS_PATH.slice(0, index));
    if (parent !== undefined && key in parent && objectAt(parent, [key]) === undefined) {
      throw new MountPointsFileError(file, { kind: 'memberNotAnObject', member: MEMBERS_PATH.slice(0, index + 1).join('.') });
    }
  });
}

function declaredMountPoints(configuration: Configuration): Record<string, string> {
  const mountPoints = objectAt(configuration, MEMBERS_PATH) ?? {};
  return Object.fromEntries(
    Object.entries(mountPoints).flatMap(([api, mount]) => {
      const at = (mount as { at?: unknown } | null)?.at;
      return typeof at === 'string' ? [[api, at]] : [];
    }),
  );
}

function pathsToAdd(declared: Readonly<Record<string, string>>, paths: Readonly<Record<string, string>>): Record<string, string> {
  const added: Record<string, string> = {};
  for (const [api, typed] of Object.entries(paths)) {
    const mountPath = normalizedMountPath(typed);
    if (mountPath === '') continue;
    const former = declared[api];
    if (former !== undefined) {
      if (declaresMountPath(former, mountPath)) continue;
      throw new MountPathError(api, mountPath, { kind: 'alreadyGiven', at: former });
    }
    const problem = mountPathProblem(api, typed, { ...declared, ...added });
    if (problem !== undefined) throw new MountPathError(api, problem.kind === 'notAPath' ? typed.trim() : mountPath, problem);
    added[api] = mountPath;
  }
  return added;
}

function objectAt(configuration: Configuration, keys: readonly string[]): Configuration | undefined {
  let current: unknown = configuration;
  for (const key of keys) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined;
    current = (current as Configuration)[key];
  }
  return typeof current === 'object' && current !== null && !Array.isArray(current) ? (current as Configuration) : undefined;
}

function withMountPoints(configuration: Configuration, added: Readonly<Record<string, string>>): Configuration {
  const mocks = objectAt(configuration, ['mocks']) ?? {};
  const mountPoints = objectAt(configuration, MEMBERS_PATH) ?? {};
  const mounts = Object.fromEntries(Object.entries(added).map(([api, at]) => [api, { at }]));
  return { ...configuration, mocks: { ...mocks, mountPoints: { ...mountPoints, ...mounts } } };
}

function withMountPointsAdded(text: string, configuration: Configuration, added: Readonly<Record<string, string>>): string {
  const held = MEMBERS_PATH.findIndex((_, index) => objectAt(configuration, MEMBERS_PATH.slice(0, index + 1)) === undefined);
  const depth = held === -1 ? MEMBERS_PATH.length : held;
  const span = objectSpan(text, MEMBERS_PATH.slice(0, depth));
  const unit = /\n([ \t]+)"/.exec(text)?.[1] ?? '  ';
  const closingIndent = lineIndentAt(text, span.open);
  const before = text.slice(0, span.close).replace(/\s*$/, '');
  const separator = before.endsWith('{') ? '' : ',';
  const members = block(MEMBERS_PATH.slice(depth), added, `${closingIndent}${unit}`, unit);
  const lineEnd = text.includes('\r\n') ? '\r\n' : '\n';
  return `${before}${separator}${`\n${members}\n`.replace(/\n/g, lineEnd)}${closingIndent}${text.slice(span.close)}`;
}

function block(keys: readonly string[], added: Readonly<Record<string, string>>, indent: string, unit: string): string {
  const [key, ...rest] = keys;
  if (key === undefined) {
    return Object.entries(added)
      .map(([api, at]) => `${indent}${JSON.stringify(api)}: { "at": ${JSON.stringify(at)} }`)
      .join(',\n');
  }
  return `${indent}${JSON.stringify(key)}: {\n${block(rest, added, `${indent}${unit}`, unit)}\n${indent}}`;
}

interface Span {
  readonly open: number;
  readonly close: number;
}

function objectSpan(text: string, keys: readonly string[]): Span {
  let span = bracesFrom(text, text.indexOf('{'));
  for (const key of keys) span = memberObject(text, span, key);
  return span;
}

function memberObject(text: string, span: Span, key: string): Span {
  let depth = 0;
  for (let index = span.open + 1; index < span.close; index += 1) {
    const character = text[index];
    if (character === '"') {
      const end = stringEnd(text, index);
      const member = /^\s*:\s*\{/.exec(text.slice(end + 1));
      if (depth === 0 && member !== null && JSON.parse(text.slice(index, end + 1)) === key) return bracesFrom(text, end + member[0].length);
      index = end;
    } else if (character === '{' || character === '[') depth += 1;
    else if (character === '}' || character === ']') depth -= 1;
  }
  throw new Error(`"${key}" is not an object of its own in the file.`);
}

function bracesFrom(text: string, open: number): Span {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') index = stringEnd(text, index);
    else if (character === '{') depth += 1;
    else if (character === '}' && --depth === 0) return { open, close: index };
  }
  throw new Error('The file closes no object.');
}

function stringEnd(text: string, quote: number): number {
  for (let index = quote + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === '"') return index;
  }
  return text.length;
}

function lineIndentAt(text: string, index: number): string {
  const lineStart = text.lastIndexOf('\n', index) + 1;
  return /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? '';
}
