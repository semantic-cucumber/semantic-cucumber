import { writtenKeyword } from '../../../analysis/sources/gherkin-lines';
import { writePhrase } from './phrase-writing';
import type { EditorProject } from './editor-project';
import type { FeatureStep } from './feature-steps';
import { lineRange } from './locations';
import type { Range } from '../protocol';

export interface TextEdit {
  readonly range: Range;
  readonly newText: string;
}

/**
 * The presentation goes first in the scenario, never in the Background: another scenario may present the same name,
 * and the library refuses a name presented twice. The Given it now precedes reads on as an And.
 */
export function presentationEdits(text: string, steps: readonly FeatureStep[], step: FeatureStep, presentation: string): { readonly edits: TextEdit[]; readonly at: Range } {
  const first = steps.find((candidate) => !candidate.inBackground && candidate.blockLine === step.blockLine) ?? step;
  const written = text.split('\n')[first.line] ?? '';
  const keywordColumn = written.indexOf(first.keyword);
  const indent = written.slice(0, keywordColumn);
  const edits = [{ range: lineRange(first.line), newText: `${indent}${presentation}\n` }];
  if (first.kind === 'given') edits.push({ range: lineRange(first.line, keywordColumn, keywordColumn + first.keyword.length), newText: writtenKeyword(text, 'and') });
  return { edits, at: lineRange(first.line, indent.length) };
}

/** The step that presents a name in the feature's language, with the project's own `Given.Actor` phrase when it has one. */
export function presentationOf(project: EditorProject, featureText: string, name: string, type: string): string {
  const presenting = project.declarations.find((declaration) => declaration.operation === 'ActorIs' && typeof declaration.pattern === 'string');
  const phrase = presenting === undefined ? `${name} is ${articleOf(type)} ${type}` : writePhrase(presenting.pattern as string, [name, type]);
  return `${writtenKeyword(featureText, 'given')} ${phrase}`;
}

/** The step at this line, its keyword kept, now reading this text. */
export function rewrittenStep(text: string, step: FeatureStep, stepText: string): string {
  const lines = text.split('\n');
  const written = lines[step.line] ?? '';
  lines[step.line] = written.slice(0, step.textStart) + stepText + written.slice(step.textEnd);
  return lines.join('\n');
}

/** The text once these edits are applied, none overlapping another. */
export function appliedEdits(text: string, edits: readonly TextEdit[]): string {
  const offsets = lineOffsets(text);
  const offsetOf = ({ line, character }: Range['start']) => (offsets[line] ?? text.length) + character;
  return [...edits]
    .sort((left, right) => offsetOf(right.range.start) - offsetOf(left.range.start))
    .reduce((result, edit) => result.slice(0, offsetOf(edit.range.start)) + edit.newText + result.slice(offsetOf(edit.range.end)), text);
}

function lineOffsets(text: string): number[] {
  const offsets = [0];
  for (let index = 0; index < text.length; index += 1) if (text[index] === '\n') offsets.push(index + 1);
  return offsets;
}

function articleOf(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}
