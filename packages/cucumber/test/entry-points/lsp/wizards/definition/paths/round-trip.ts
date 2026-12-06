import path from 'node:path';
import ts from 'typescript';
import type { EditorProject, FeatureStepAt } from '../../../../../../src/entry-points/lsp/workspace/editor-project';
import type { WizardStep } from '../../../../../../src/entry-points/lsp/protocol';
import type { Translator } from '../../../../../../src/i18n';
import { definitionWizardOn, textSamples, type ExploredStart } from './explored-starts';
import { compileErrorsApart, cursorLineOf } from './path-checks';
import { signatureDifferences, signatureOf, type WritingSignature } from './round-trip-shape';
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
 * follows: one of its paths has to write the same definition again, compile, and read every step it read.
 */
export function writtenAgain(
  project: EditorProject,
  compiler: ProjectCompiler,
  handWritten: HandWritten,
  translate: Translator,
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
  const trips: RoundTrip[] = [];
  for (const bounds of boundsFor(expected)) {
    trips.push(walkedWithin(bounds));
    if (trips.at(-1)!.verdict === 'written again') break;
  }
  return verdictAcross(trips);

  function walkedWithin(bounds: Bounds): RoundTrip {
    const { paths } = explore(wizard!, samplesTaking(), bounds);
    const capped = paths.length > bounds.paths ? { capped: true as const } : {};
    const finished = paths.filter((found): found is WizardPath & { end: { kind: 'finished' } } => found.end.kind === 'finished');
    const compared = finished.map((found) => {
      const code = found.end.walk.preview?.code ?? '';
      const signature = signatureOf(code);
      return {
        found,
        code,
        differences: signature === undefined ? ['code unreadable'] : signatureDifferences(signature, expected, project.actorTypes),
      };
    });
    const same = compared.filter((candidate) => candidate.differences.length === 0);
    const closest = (candidates: typeof compared) => {
      const best = [...candidates].sort((first, second) => first.differences.length - second.differences.length)[0];
      return best === undefined
        ? undefined
        : {
            answers: best.found.answers.map(([id, value]) => `${id}=${value}`).join(' '),
            code: best.code,
            differences: best.differences,
          };
    };
    if (same.length === 0)
      return {
        verdict: 'not reached',
        expected: statement.text,
        replayed: shown,
        paths: paths.length,
        ...capped,
        ...optional('closest', closest(compared)),
      };

    const baseline = new Set(compiler.errorsWith(removed).map(messageOf));
    const checked = uniqueByCode(same).map((candidate) => {
      const written = new Map([...removed, ...writtenTexts(candidate.found.end.walk.files ?? [])]);
      const errors = compiler.errorsWith(written).filter((error) => !baseline.has(messageOf(error)));
      const { compileErrors } = compileErrorsApart(errors, cursorLineOf(candidate.found.end.walk.result?.reveal, written));
      return {
        candidate,
        compileErrors,
        unread: unreadSteps(project, written, readers),
      };
    });
    const sound = checked.find((check) => check.compileErrors.length === 0 && check.unread.length === 0);
    if (sound !== undefined)
      return {
        verdict: 'written again',
        expected: statement.text,
        replayed: shown,
        paths: paths.length,
      };
    const best = checked.find((check) => check.compileErrors.length === 0) ?? checked[0]!;
    return {
      verdict: best.compileErrors.length > 0 ? 'does not compile' : 'reads fewer steps',
      expected: statement.text,
      replayed: shown,
      paths: paths.length,
      ...capped,
      closest: {
        answers: best.candidate.found.answers.map(([id, value]) => `${id}=${value}`).join(' '),
        code: best.candidate.code,
        differences: [],
      },
      compileErrors: best.compileErrors,
      unread: best.unread,
    };
  }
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

function uniqueByCode<Candidate extends { readonly code: string }>(candidates: readonly Candidate[]): Candidate[] {
  return [...new Map(candidates.map((candidate) => [candidate.code, candidate])).values()];
}

function messageOf(error: string): string {
  return error.replace(/^[^:]+:\d+: /, '');
}
