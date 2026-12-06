import path from 'node:path';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { locationAt } from '../workspace/locations';
import type { Location, Range } from '../protocol';

/** A place to go, with the words of the feature an editor underlines while the author holds the key to go there. */
export interface DefinitionLink {
  readonly originSelectionRange: Range;
  readonly targetUri: string;
  readonly targetRange: Range;
  readonly targetSelectionRange: Range;
}

/** Where an editor goes from a step or an actor: the definitions that read the whole step, the class of the actor's type. */
export function definitionsAt(project: EditorProject, steps: readonly ResolvedStep[], line: number, character: number): DefinitionLink[] {
  const step = steps.find((candidate) => candidate.line === line && character >= candidate.textStart && character <= candidate.textEnd);
  if (step === undefined) return [];
  const mention = project.mentionAt(steps, line, character);
  if (mention !== undefined) {
    const className = project.classOfType(mention.type);
    const site = className === undefined ? undefined : project.classSite(className);
    return site === undefined ? [] : [linkFrom(rangeOn(line, mention.start, mention.end), locationAt(site.file, site.line))];
  }
  const declarations = [...new Set((step.played[0]?.matches ?? []).map(({ declaration }) => declaration))];
  return declarations.map((declaration) => linkFrom(rangeOn(line, step.textStart, step.textEnd), locationAt(path.join(project.root, declaration.file), declaration.line - 1)));
}

function rangeOn(line: number, start: number, end: number): Range {
  return { start: { line, character: start }, end: { line, character: end } };
}

function linkFrom(origin: Range, target: Location): DefinitionLink {
  return { originSelectionRange: origin, targetUri: target.uri, targetRange: target.range, targetSelectionRange: target.range };
}
