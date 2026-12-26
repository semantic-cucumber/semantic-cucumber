import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EditorProject } from '../../../../../../src/entry-points/lsp/workspace/editor-project';
import type { Walk } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import type { BatchCompiler } from './batch-compiler';
import type { ExploredFeature } from './explored-starts';
import { appliedEdit, projectWith, writtenTexts, type ProjectCompiler } from './written-project';

/** What a finished path is checked for, mechanically: each defect it shows, none when it holds. */
export interface PathDefects {
  /** Files whose text the edit makes differ from what the assistant showed. */
  readonly editShowsOtherwise: readonly string[];
  /** The step once written: what reads it, `semantic` when the new definition does. */
  readonly stepRead: string;
  /** Steps of the scenario no longer read by one definition only. */
  readonly ambiguous: readonly string[];
  readonly compileErrors: readonly string[];
  /** The errors on the line the author's cursor is left on: the one thing left to write, a gap, not a defect. */
  readonly leftToWrite: readonly string[];
}

interface Cursor {
  readonly uri: string;
  readonly range: { readonly start: { readonly line: number } };
}

/** The line the author's cursor is left on, as written. */
export interface CursorLine {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

export function defectsOf(project: EditorProject, compiler: ProjectCompiler, feature: ExploredFeature, walk: Walk): PathDefects {
  return defectsGiven(compiler.errorsWith(writtenTexts(walk.files ?? [])), project, feature, walk);
}

/** The defects of each walk of one step, compiled together. */
export function defectsOfEach(project: EditorProject, compiler: BatchCompiler, feature: ExploredFeature, walks: readonly Walk[]): PathDefects[] {
  const errors = compiler.errorsOfEach(walks.map((walk) => writtenTexts(walk.files ?? [])));
  return walks.map((walk, index) => defectsGiven(errors[index]!, project, feature, walk));
}

function defectsGiven(errors: readonly string[], project: EditorProject, feature: ExploredFeature, walk: Walk): PathDefects {
  const written = writtenTexts(walk.files ?? []);
  const textOf = (file: string) => (file === feature.file ? feature.text : project.textOf(file));
  const edited = appliedEdit(walk.result?.edit, textOf);
  const editShowsOtherwise = [...new Set([...written.keys(), ...edited.keys()])].filter((file) => written.get(file) !== edited.get(file));
  const featureText = written.get(feature.file) ?? feature.text;
  const after = projectWith(project, new Map([...written, [feature.file, featureText]]));
  const steps = after.stepsOf(feature.file, featureText);
  const step = steps.at(-1);
  return {
    editShowsOtherwise,
    stepRead: step === undefined ? 'missing' : step.status,
    ambiguous: steps.filter((candidate) => candidate.status === 'ambiguous').map((candidate) => candidate.text),
    ...compileErrorsApart(errors, cursorLineOf(walk.result?.reveal, written)),
  };
}

export function cursorLineOf(cursor: Cursor | undefined, written: ReadonlyMap<string, string>): CursorLine | undefined {
  if (cursor === undefined) return undefined;
  const file = fileURLToPath(cursor.uri);
  const text = written.get(file)?.split('\n')[cursor.range.start.line];
  return text === undefined ? undefined : { file: path.basename(file), line: cursor.range.start.line + 1, text };
}

// The assistant leaves to the author what that line still misses: the keys of the input it wrote `{}`, or an argument
// it did not write at all. Any other error on that line is a defect, the whole callback of a When standing on it.
export function compileErrorsApart(errors: readonly string[], cursor: CursorLine | undefined): Pick<PathDefects, 'compileErrors' | 'leftToWrite'> {
  const isGap = (error: string) => cursor !== undefined && error.startsWith(`${cursor.file}:${cursor.line}: `) && isLeftToWrite(error.slice(`${cursor.file}:${cursor.line}: `.length), cursor.text);
  return { compileErrors: errors.filter((error) => !isGap(error)), leftToWrite: errors.filter(isGap) };
}

function isLeftToWrite(message: string, line: string): boolean {
  const arity = /^Expected (?:at least )?(\d+)(?:-\d+)? arguments?, but got (\d+)\.$/.exec(message);
  if (arity !== null) return Number(arity[2]) < Number(arity[1]);
  return message.startsWith("Argument of type '[{}]' is not assignable to parameter of type '[input: ") && /\.performs\(.*, \{\}\)/.test(line);
}

export function isSound(defects: PathDefects): boolean {
  return defects.editShowsOtherwise.length === 0 && defects.stepRead === 'semantic' && defects.ambiguous.length === 0 && defects.compileErrors.length === 0;
}
