import path from 'node:path';
import { balanced } from './actions';
import { blankComments, objectEntries } from '../sources/source-text';

export interface InfraRead {
  /** The file calling `initSemantics`, where a type of actor is registered. */
  readonly initFile: string;
  /** What `initSemantics({ infra })` builds: a front plays pages, a back does not. Absent when it cannot be read. */
  readonly shape?: 'front' | 'back';
}

interface SourceFile {
  readonly file: string;
  readonly source: string;
}

/** The text of a file of the project the analysis did not read; nothing when there is no such file. */
export type UnreadModule = (file: string) => string | undefined;

const ARROW = /^(?:async\s*)?(?:\([^)]*\)(?:\s*:[^=]+)?|[\p{L}_$][\p{L}\p{N}_$]*)\s*=>\s*/u;

const BUILDERS = new Set(['front', 'back']);

/**
 * The infra `initSemantics({ infra })` builds: `front({ … }).withExternalApis(…)` gives `front`. An infra given by name is
 * followed to its constant, in the same file or a module of the project it imports.
 */
export function readInfra(files: readonly SourceFile[], unreadModule: UnreadModule = () => undefined): InfraRead | undefined {
  return infrasOf(files, unreadModule)[0];
}

/** What every suite of the files is, when they agree: a root may hold a back and a front, each checked from its own folder. */
export function shapeOfEverySuite(files: readonly SourceFile[], unreadModule: UnreadModule): InfraRead['shape'] {
  const [shape, ...others] = new Set(infrasOf(files, unreadModule).map((infra) => infra.shape));
  return others.length === 0 ? shape : undefined;
}

function infrasOf(files: readonly SourceFile[], unreadModule: UnreadModule): InfraRead[] {
  return files.flatMap(({ file, source }) => {
    const content = blankComments(source);
    const call = /\binitSemantics\s*\(\s*\{/.exec(content);
    if (call === null) return [];
    const options = balanced(content, call.index + call[0].length - 1);
    const value = options === undefined ? undefined : objectEntries(options).get('infra');
    const builder = value === undefined ? undefined : builderOf(value) ?? builderNamed(value, { file, source: content }, moduleReader(files, unreadModule));
    return [{ initFile: file, ...(builder === undefined || !BUILDERS.has(builder) ? {} : { shape: builder as 'front' | 'back' }) }];
  });
}

/**
 * The first call of a chain: `front` for `front({ … }).withExternalApis(…)`. An infra built later, once its containers run, is a
 * function: its builder is the one it returns at once, or the one its last `return` calls.
 */
function builderOf(expression: string): string | undefined {
  const trimmed = expression.trim();
  const arrow = ARROW.exec(trimmed);
  const body = arrow === null ? trimmed : trimmed.slice(arrow[0].length);
  const isABlock = arrow === null ? /^(?:async\s+)?function\b/.test(trimmed) : body.startsWith('{');
  const returned = isABlock ? [...body.matchAll(/\breturn\s+([^;]+)/gu)].at(-1)?.[1] : body;
  return returned === undefined ? undefined : /^([\p{L}_$][\p{L}\p{N}_$]*)\s*\(/u.exec(returned.trim())?.[1];
}

/** The builder of the constant a name holds: declared in this file, or exported by the module it is imported from. */
function builderNamed(name: string, here: SourceFile, moduleAt: UnreadModule): string | undefined {
  if (!/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name)) return undefined;
  const local = constantIn(here.source, name);
  if (local !== undefined) return builderOf(local);
  const imported = importOf(here.source, name);
  if (imported === undefined) return undefined;
  const base = path.join(path.dirname(here.file), imported.specifier).replace(/\.js$/, '');
  const module = moduleAt(`${base}.ts`) ?? moduleAt(path.join(base, 'index.ts'));
  const exported = module === undefined ? undefined : constantIn(blankComments(module), imported.exportedName);
  return exported === undefined ? undefined : builderOf(exported);
}

// A front's infra imports its builder from the browser package alone: its module is no step nor system file, so the
// analysis never read it.
function moduleReader(files: readonly SourceFile[], unreadModule: UnreadModule): UnreadModule {
  return (file) => files.find((candidate) => candidate.file === file)?.source ?? unreadModule(file);
}

function constantIn(content: string, name: string): string | undefined {
  const declared = new RegExp(String.raw`(?:const|let|var)\s+${name}\s*(?::[^=;]+)?=\s*([^;]+)`, 'u').exec(content);
  return declared?.[1];
}

/** `import { infra } from './browser'`, or `{ built as infra }`: the module and the name it exports. */
function importOf(content: string, name: string): { specifier: string; exportedName: string } | undefined {
  for (const statement of content.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](\.[^'"]*)['"]/g)) {
    for (const element of (statement[1] ?? '').split(',')) {
      const [exported, local = exported] = element.trim().split(/\s+as\s+/);
      if (local?.trim() === name && exported !== undefined) return { specifier: statement[2] ?? '', exportedName: exported.trim() };
    }
  }
  return undefined;
}
