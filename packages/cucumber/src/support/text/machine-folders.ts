import path from 'node:path';
import { escapeRegExp } from '../escape-regexp';

/** The folders that name the machine a run was played on: the project's own, the one of its repository, its user's. */
export interface MachineFolders {
  readonly project: string;
  readonly home: string;
  /** Absent outside a repository. */
  readonly repository?: string;
}

/** A value whose texts name none of the folders of the machine: the very same when they named none. */
export type WithoutMachineFolders = <Value>(value: Value) => Value;

/** What stands for a folder: alone, before a path below it, and behind the start of a longer path. */
interface Replacement {
  readonly alone: string;
  readonly below: string;
  readonly inALongerPath: string;
}

interface WrittenFolder {
  readonly written: string;
  readonly separator: string;
  readonly replacement: Replacement;
}

// `/proj` stands neither in `/proj-two` nor in `/proj.bak`; the dot that ends a sentence is no part of a name.
const END_OF_NAME = '(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}])';
// Behind the scheme of an address, its host, the prefix of a development server or the folder a container mounts, a path
// stays one: `file:///src/a.ts`, `/host_mnt/~/a.ts`.
const START_OF_A_LONGER_PATH = /(?::\/\/[\w.-]*\/?|\/@fs\/?|(?:^|[\s"'`(=,:])(?:\/[\p{L}\p{N}_.~-]+)+)$/u;
// Routes alone are kept, everything else is taken for a folder: the host of a server or the verb of a call before it.
// A path before it tells nothing: a container mounts `/home/alice` as `/host_mnt/home/alice`.
const ROUTE_BEFORE = /(?:\b(?:https?|wss?):\/\/[^\s"'<>/?#]+|\b(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\s+)(?:\/[\p{L}\p{N}_.~%-]+)*$/u;
const LONGEST_CONTEXT = 300;
// The path a call was sent to joins it to its span and to the route the application declares, compared whole.
const ROUTE_ATTRIBUTES: ReadonlySet<string> = new Set(['url.path', 'http.route', 'http.target']);

export function withoutMachineFolders(folders: MachineFolders): WithoutMachineFolders {
  const rules = writtenFoldersOf(folders).map((folder) => ({ folder, pattern: patternOf(folder) }));
  const inText = (text: string): string => rules.reduce((read, { folder, pattern }) => withoutFolder(read, folder, pattern), text);
  return (value) => mappedTexts(value, inText) as typeof value;
}

function writtenFoldersOf({ project, home, repository }: MachineFolders): WrittenFolder[] {
  const separator = project.includes('\\') ? '\\' : '/';
  const fromProject = { alone: `.${separator}`, below: '', inALongerPath: '' };
  const fromHome = { alone: '~', below: '~', inALongerPath: '~' };
  const written = [...writingsOf(home, fromHome), ...(repository === undefined || repository === project ? [] : writingsOf(repository, fromRepository(project, repository))), ...writingsOf(project, fromProject)];
  const lastOfEach = [...new Map(written.map((folder) => [folder.written, folder])).values()];
  return lastOfEach.sort((one, other) => other.written.length - one.written.length);
}

/** A neighbour of the project in its repository is written from the project: `../lib/prices.json`. */
function fromRepository(project: string, repository: string): Replacement {
  const upwards = path.relative(project, repository).split(path.sep).join('/');
  return { alone: upwards, below: upwards, inALongerPath: '' };
}

function patternOf({ written, separator }: WrittenFolder): RegExp {
  // Windows tells no case apart, and its tools write the drive in either.
  return new RegExp(`${escapeRegExp(written)}(?:(${escapeRegExp(separator)})|${END_OF_NAME})`, /^[A-Za-z]:|^[A-Za-z]%3A/.test(written) ? 'giu' : 'gu');
}

function withoutFolder(text: string, folder: WrittenFolder, pattern: RegExp): string {
  return text.replace(pattern, (named, below: string | undefined, at: number) => {
    const before = text.slice(Math.max(0, at - LONGEST_CONTEXT), at);
    if (named.startsWith('/') && ROUTE_BEFORE.test(before)) return named;
    if (START_OF_A_LONGER_PATH.test(before)) return shownInALongerPath(folder, below ?? '');
    return shownApart(folder, below ?? '', text.slice(at + named.length));
  });
}

function shownInALongerPath({ written, separator, replacement }: WrittenFolder, below: string): string {
  // A Windows folder starts with its drive: the path already holds the separator before it.
  const kept = written.startsWith(separator) ? separator : '';
  return replacement.inALongerPath === '' ? kept : `${kept}${replacement.inALongerPath}${below}`;
}

function shownApart({ replacement }: WrittenFolder, below: string, after: string): string {
  const goesOn = below !== '' && /^[\p{L}\p{N}_.@%$~-]/u.test(after);
  if (!goesOn) return replacement.alone;
  return replacement.below === '' ? '' : `${replacement.below}${below}`;
}

/** Every way the folder is written in a text: a path, an address, a JSON or a source text, its accents composed or not. */
function writingsOf(folder: string, replacement: Replacement): WrittenFolder[] {
  // A container plays in `/app`, whose name is also the start of a route: nothing tells one from the other.
  if (folder.split(/[/\\]/).filter((segment) => segment !== '').length < 2) return [];
  const forms = [...new Set([folder, folder.replace(/^\/private(?=\/)/, '')].flatMap((written) => [written, written.normalize('NFC'), written.normalize('NFD')]))];
  return forms.flatMap(writingsOfPath).map(([written, separator]) => ({ written, separator, replacement }));
}

function writingsOfPath(folder: string): (readonly [written: string, separator: string])[] {
  const slashed = folder.split('\\').join('/');
  const encodedInAnAddress = encodeURI(slashed).replace(/[#?]/g, encodeURIComponent);
  const everywhere = [[slashed, '/'], [encodedInAnAddress, '/'], [encodeURIComponent(slashed), '%2F']] as const;
  if (!folder.includes('\\')) return [...everywhere];
  return [[folder, '\\'], [folder.split('\\').join('\\\\'), '\\\\'], [encodeURIComponent(folder), '%5C'], ...everywhere];
}

function mappedTexts(value: unknown, inText: (text: string) => string): unknown {
  if (typeof value === 'string') return inText(value);
  if (Array.isArray(value)) return sameUnlessMoved(value, value.map((element) => mappedTexts(element, inText)));
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const entries = Object.entries(value);
  const isACall = typeof (value as { method?: unknown }).method === 'string';
  const mapped = entries.map(([key, nested]) => (ROUTE_ATTRIBUTES.has(key) || (isACall && key === 'path') ? nested : mappedTexts(nested, inText)));
  return entries.every(([, nested], index) => nested === mapped[index]) ? value : Object.fromEntries(entries.map(([key], index) => [key, mapped[index]]));
}

function sameUnlessMoved(elements: readonly unknown[], mapped: readonly unknown[]): readonly unknown[] {
  return elements.every((element, index) => element === mapped[index]) ? elements : mapped;
}
