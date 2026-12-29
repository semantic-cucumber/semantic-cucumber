import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { declaresMountPath, MountPathError, mountPathProblem, normalizedMountPath } from '../../../authoring/planning/mount-path';
import type { FileWrite } from '../../../authoring/planning/plan';
import { lineIndentAt, objectSpan } from './json-text';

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

/**
 * Only the members added change: the rest of the file is the person's, kept as written, its layout included. `planned`, what init already adds to the file: both go in one write.
 */
export function planMountPaths(projectRoot: string, paths: Readonly<Record<string, string>>, planned?: string): FileWrite | undefined {
  if (Object.values(paths).every((typed) => normalizedMountPath(typed) === '')) return undefined;
  const file = path.join(projectRoot, CONFIGURATION_FILE);
  const exists = fs.existsSync(file);
  const written = planned ?? (exists ? fs.readFileSync(file, 'utf8') : undefined);
  const text = written ?? '{}\n';
  const configuration = readConfiguration(file, text);
  const added = pathsToAdd(declaredMountPoints(configuration), paths);
  if (Object.keys(added).length === 0) return undefined;

  const content = written !== undefined ? withMountPointsAdded(text, configuration, added) : `{\n${block([...MEMBERS_PATH], added, '  ', '  ')}\n}\n`;
  if (!isDeepStrictEqual(readConfiguration(file, content), withMountPoints(configuration, added))) {
    throw new Error(`${file}: its "mocks.mountPoints" cannot be added to alone, write the paths there by hand.`);
  }
  return { file, content, created: !exists };
}

export function mountPointsDeclaredIn(projectRoot: string): Record<string, string> {
  const file = path.join(projectRoot, CONFIGURATION_FILE);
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
