import path from 'node:path';
import ts from 'typescript';
import type { EditorProject, FeatureStepAt } from '../../../../../../src/entry-points/lsp/workspace/editor-project';
import type { WizardStep } from '../../../../../../src/entry-points/lsp/protocol';
import type { Walk } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import type { Translator } from '../../../../../../src/i18n';
import { definitionWizardOn, textSamples, type ExploredStart } from './explored-starts';
import { compileErrorsApart, cursorLineOf } from './path-checks';
import { signatureDifferences, signatureDistance, signatureOf, type WritingSignature } from './round-trip-shape';
import { DEFAULT_BOUNDS, explore, type Bounds, type WizardPath } from './wizard-paths';
import { projectWith, writtenTexts, type ProjectCompiler } from './written-project';

const SECOND_ONES_WALKED: Bounds = { ...DEFAULT_BOUNDS, orthogonal: /^(file|fileName|rows[2-9])$/ };

// The bench walks a second check or system with the first one's answers alone, so a definition that checks two needs
// them walked whole. Only then: walked whole, the questions of a screen overflow the bound of paths before their end.
export function boundsFor(expected: WritingSignature): readonly Bounds[] {
  return expected.chain.length > 1 ? [DEFAULT_BOUNDS, SECOND_ONES_WALKED] : [DEFAULT_BOUNDS];
}

/** A definition written by hand, where it lies: its file from the root of its project, its 1-based line. */
export interface HandWritten {
  readonly file: string;
  readonly line: number;
}

export type RoundTripVerdict =
  'written again' | 'not offered' | 'read only by outlines' | 'not reached' | 'does not compile' | 'reads fewer steps' | 'inconclusive';

export interface RoundTrip {
  readonly verdict: RoundTripVerdict;
  readonly expected: string;
  readonly replayed?: string;
  readonly paths?: number;
  /** The walk stopped at its bound of paths: a path not reached may lie beyond it. */
  readonly capped?: true;
  /** Why the assistant is not offered on the step once the definition is taken out. */
  readonly reason?: string;
  /** The path that came closest, what it wrote and what it chose otherwise. */
  readonly closest?: {
    readonly answers: string;
    readonly code: string;
    readonly differences: readonly string[];
  };
  readonly compileErrors?: readonly string[];
  readonly unread?: readonly string[];
}

/**
 * The definition taken out of its file, the assistant explored on the first step it read, with the steps that step
 * follows: one of its paths has to write the same definition again, compile, and read every step it read. The answers
 * whose preview comes closest to the definition are walked first, so that one the assistant can write is found within a
 * few paths. At `most` that many are walked.
 */
export function writtenAgain(
  project: EditorProject,
  compiler: ProjectCompiler,
  handWritten: HandWritten,
  translate: Translator,
  most: number = DEFAULT_BOUNDS.paths,
): RoundTrip {
  const declaration = project.declarations.find((candidate) => candidate.file === handWritten.file && candidate.line === handWritten.line);
  if (declaration === undefined) throw new Error(`No definition at ${handWritten.file}:${handWritten.line}`);
  const file = path.join(project.root, declaration.file);
  const original = project.textOf(file);
  const statement = statementAt(original, declaration.line);
  const expected = signatureOf(statement.text)!;
  const removed = new Map([[file, original.slice(0, statement.start) + original.slice(statement.end)]]);
  const readers = project.stepsReading(declaration);
  const replayed = readers.find((reader) => !reader.step.text.includes('<'));
  if (replayed === undefined) return { verdict: 'read only by outlines', expected: statement.text };
  const start = startOf(project, replayed);
  const shown = [...start.before, start.step].join(' / ');
  const without = projectWith(project, removed);

  let wizard;
  try {
    wizard = definitionWizardOn(without, start, translate);
  } catch (error) {
    return {
      verdict: 'not offered',
      expected: statement.text,
      replayed: shown,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
  let baseline: ReadonlySet<string> | undefined;
  const trips: RoundTrip[] = [];
  for (const bounds of boundsFor(expected)) {
    trips.push(walkedWithin({ ...bounds, paths: most }));
    if (trips.at(-1)!.verdict === 'written again') break;
  }
  return verdictAcross(trips);

  function walkedWithin(bounds: Bounds): RoundTrip {
    const compared: ComparedPath[] = [];
    const checked = new Map<string, CheckedPath>();
    // Compiled as it is met: the first sound path is the answer, and the thousands after it have nothing to add.
    const found = (path: WizardPath): boolean => {
      if (path.end.kind !== 'finished') return false;
      const candidate = comparedWith(path.answers, path.end.walk);
      compared.push(candidate);
      if (candidate.differences.length > 0 || checked.has(candidate.code)) return false;
      const check = checkedOnceWritten(candidate);
      checked.set(candidate.code, check);
      return isSound(check);
    };
    const { paths } = explore(wizard!, samplesTaking(), bounds, found, (walk) => signatureDistance(walk.preview?.code, expected, project.actorTypes));
    const capped = paths.length > bounds.paths ? { capped: true as const } : {};
    const checks = [...checked.values()];
    if (checks.length === 0)
      return {
        verdict: 'not reached',
        expected: statement.text,
        replayed: shown,
        paths: paths.length,
        ...capped,
        ...optional('closest', closestOf(compared)),
      };
    if (checks.some(isSound))
      return {
        verdict: 'written again',
        expected: statement.text,
        replayed: shown,
        paths: paths.length,
      };
    const best = checks.find((check) => check.compileErrors.length === 0) ?? checks[0]!;
    return {
      verdict: best.compileErrors.length > 0 ? 'does not compile' : 'reads fewer steps',
      expected: statement.text,
      replayed: shown,
      paths: paths.length,
      ...capped,
      closest: {
        answers: best.candidate.answers.map(([id, value]) => `${id}=${value}`).join(' '),
        code: best.candidate.code,
        differences: [],
      },
      compileErrors: best.compileErrors,
      unread: best.unread,
    };
  }

  function comparedWith(answers: WizardPath['answers'], walk: Walk): ComparedPath {
    const code = walk.preview?.code ?? '';
    const signature = signatureOf(code);
    return { answers, walk, code, differences: signature === undefined ? ['code unreadable'] : signatureDifferences(signature, expected, project.actorTypes) };
  }

  function checkedOnceWritten(candidate: ComparedPath): CheckedPath {
    baseline ??= new Set(compiler.errorsWith(removed).map(messageOf));
    const known = baseline;
    const written = new Map([...removed, ...writtenTexts(candidate.walk.files ?? [])]);
    const errors = compiler.errorsWith(written).filter((error) => !known.has(messageOf(error)));
    const { compileErrors } = compileErrorsApart(errors, cursorLineOf(candidate.walk.result?.reveal, written));
    return { candidate, compileErrors, unread: unreadSteps(project, written, readers) };
  }
}

/** A finished path, with what it wrote and how that differs from the definition taken out. */
interface ComparedPath {
  readonly answers: WizardPath['answers'];
  readonly walk: Walk;
  readonly code: string;
  readonly differences: readonly string[];
}

interface CheckedPath {
  readonly candidate: ComparedPath;
  readonly compileErrors: readonly string[];
  readonly unread: readonly string[];
}

function isSound(check: CheckedPath): boolean {
  return check.compileErrors.length === 0 && check.unread.length === 0;
}

function closestOf(compared: readonly ComparedPath[]): RoundTrip['closest'] {
  const best = [...compared].sort((first, second) => first.differences.length - second.differences.length)[0];
  if (best === undefined) return undefined;
  return { answers: best.answers.map(([id, value]) => `${id}=${value}`).join(' '), code: best.code, differences: best.differences };
}

/** A walk that wrote the definition again wins, then one that wrote its shape, and a wider walk stopped short cannot tell. */
export function verdictAcross(trips: readonly RoundTrip[]): RoundTrip {
  const written = trips.find((trip) => trip.verdict === 'written again');
  if (written !== undefined) return written;
  const shaped = trips.find((trip) => trip.verdict === 'does not compile' || trip.verdict === 'reads fewer steps');
  if (shaped !== undefined) return shaped;
  const widest = trips.at(-1)!;
  return widest.capped === true ? { ...widest, verdict: 'inconclusive' } : widest;
}

function optional<Key extends string, Value>(key: Key, value: Value | undefined): { [K in Key]?: Value } {
  return (value === undefined ? {} : { [key]: value }) as {
    [K in Key]?: Value;
  };
}

/** The statement written on a 1-based line, with where it starts and ends, its line break included. */
export function statementAt(source: string, line: number): { readonly text: string; readonly start: number; readonly end: number } {
  const file = ts.createSourceFile('steps.ts', source, ts.ScriptTarget.Latest, true);
  const statement = file.statements.find((candidate) => file.getLineAndCharacterOfPosition(candidate.getStart(file)).line + 1 === line);
  if (statement === undefined) throw new Error(`No statement on line ${line}`);
  const end = source[statement.getEnd()] === '\n' ? statement.getEnd() + 1 : statement.getEnd();
  return {
    text: statement.getText(file),
    start: statement.getStart(file),
    end,
  };
}

/** The step replayed in a scenario of its own, after the steps its scenario and its background play before it. */
export function startOf(project: EditorProject, reader: FeatureStepAt): ExploredStart {
  const lines = project.textOf(reader.file).split('\n');
  const before = reader.steps
    .filter((step) => step.line < reader.step.line && (step.inBackground || step.blockLine === reader.step.blockLine))
    .map((step) => `${step.keyword.trim()} ${step.text}`);
  return {
    before,
    step: `${reader.step.keyword.trim()} ${reader.step.text}`,
    ...argumentUnder(lines, reader.step.line),
  };
}

function argumentUnder(lines: readonly string[], line: number): Pick<ExploredStart, 'docString' | 'table'> {
  const next = lines[line + 1]?.trim() ?? '';
  if (next.startsWith('"""') || next.startsWith('```')) {
    const fence = next.slice(0, 3);
    const end = lines.findIndex((candidate, index) => index > line + 1 && candidate.trim().startsWith(fence));
    const indent = lines[line + 1]!.indexOf(fence);
    return {
      docString: lines
        .slice(line + 2, end)
        .map((content) => content.slice(indent))
        .join('\n'),
    };
  }
  if (next.startsWith('|')) {
    const rows: string[][] = [];
    for (let index = line + 1; lines[index]?.trim().startsWith('|'); index += 1)
      rows.push(
        lines[index]!.trim()
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim()),
      );
    return { table: rows };
  }
  return {};
}

// A row is the author's to write: one the bench would type, or the removed definition's, which names the values of
// its own phrase, would make a sound definition fail to compile on what only the author knows. An empty row compiles.
function samplesTaking() {
  return (step: Extract<WizardStep, { kind: 'text' }>) => {
    const samples = textSamples(step);
    return /^rows\d/.test(step.id) ? ['{}', ...samples] : samples;
  };
}

function unreadSteps(project: EditorProject, written: ReadonlyMap<string, string>, readers: readonly FeatureStepAt[]): string[] {
  const after = projectWith(project, written);
  return readers.flatMap((reader) => {
    const status = after.stepsOf(reader.file).find((candidate) => candidate.line === reader.step.line)?.status ?? 'missing';
    return status === 'semantic' ? [] : [`${path.basename(reader.file)}:${reader.step.line + 1} ${reader.step.text} (${status})`];
  });
}

function messageOf(error: string): string {
  return error.replace(/^[^:]+:\d+: /, '');
}
