import { IDENT } from '../declarations/actions';
import { closingOf } from '../sources/constant-values';
import { blankCommentTokens } from '../sources/source-text';
import type { StepDeclaration } from '../declarations/step-declarations';

const REFERENCE = String.raw`${IDENT}(?:\.${IDENT})*`;
const DERIVED_FROM = String.raw`(?:\s*:[^=;]+)?\s*=\s*derived(?:<[^()]*>)?\s*\(\s*(${REFERENCE})\s*,`;

const SYSTEM_PARTS = String.raw`${REFERENCE}\.(?:tables|collections|keys)`;
const PARTS_DESTRUCTURING = String.raw`\b(export\s+)?(?:const|let|var)\s+\{([^{}]*)\}(?:\s*:[^=;]+)?\s*=\s*(${SYSTEM_PARTS})\b(?!\s*[.(\[])`;
const DESTRUCTURED_ENTRY = String.raw`^\s*(${IDENT})(?:\s*:\s*(${IDENT}))?\s*$`;

type SourcesByName = ReadonlyMap<string, string>;

interface ReferenceSources {
  readonly slices: SourcesByName;
  readonly takenParts: SourcesByName;
}

/**
 * A step observing a derived slice, or a part taken out of its system, observes what it was taken from. A name the
 * corpus binds to two things stays as written: nothing tells which of the two a step means.
 */
export function withSourcesFollowed(declarations: readonly StepDeclaration[], sources: readonly string[]): readonly StepDeclaration[] {
  const referenceSources = referenceSourcesOf(sources.map(blankCommentTokens));
  if (referenceSources.slices.size === 0 && referenceSources.takenParts.size === 0) return declarations;
  return declarations.map((declaration) => observingSources(declaration, (reference) => rootSourceOf(reference, referenceSources)));
}

function observingSources(declaration: StepDeclaration, sourceOf: (reference: string) => string): StepDeclaration {
  const { observes, facets, checks } = declaration;
  return {
    ...declaration,
    ...(observes === undefined ? {} : { observes: sourceOf(observes) }),
    ...(facets === undefined ? {} : { facets: facets.map(sourceOf) }),
    ...(checks === undefined ? {} : { checks: checks.map((check) => ({ ...check, observes: sourceOf(check.observes) })) }),
  };
}

function rootSourceOf(reference: string, sources: ReferenceSources, followed: ReadonlySet<string> = new Set()): string {
  const [head, ...readOfThePart] = reference.split('.');
  const slice = sources.slices.get(reference);
  const part = sources.takenParts.get(head!);
  // A part may be named after its own system: its name is then followed once, or it would be followed for ever.
  const followedName = slice === undefined ? head! : reference;
  const source = slice ?? (part === undefined ? undefined : [part, ...readOfThePart].join('.'));
  if (source === undefined || followed.has(followedName)) return reference;
  return rootSourceOf(source, sources, new Set([...followed, followedName]));
}

function referenceSourcesOf(contents: readonly string[]): ReferenceSources {
  const bindings = bindingCountsOf(contents);
  const boundOnce = ({ name }: Declared): boolean => bindings.get(name) === 1;
  const constants = contents.flatMap(topLevelConstantsOf).filter(boundOnce);
  const classes = contents.flatMap(classesOf).filter(boundOnce);
  return {
    slices: new Map([...constantSlicesOf(constants), ...fieldSlicesOf(classes, constants)]),
    takenParts: new Map(destructuredPartsOf(contents, bindings)),
  };
}

/** Several files may take the same part out of its system: the name then means one thing wherever it is bound. */
function destructuredPartsOf(contents: readonly string[], bindings: ReadonlyMap<string, number>): [string, string][] {
  const taken = contents.flatMap(takenPartsOf);
  const imported = new Set(contents.flatMap(importedNamesOf));
  const exported = new Set(taken.filter((part) => part.exported).map((part) => part.name));
  const importedFromElsewhere = (name: string): boolean => imported.has(name) && !exported.has(name);
  const sourcesGiven = new Map<string, string[]>();
  for (const { name, source } of taken) sourcesGiven.set(name, [...(sourcesGiven.get(name) ?? []), source]);
  return [...sourcesGiven].flatMap(([name, sources]): [string, string][] => {
    const oneThing = new Set(sources).size === 1 && bindings.get(name) === sources.length && !importedFromElsewhere(name);
    return oneThing ? [[name, sources[0]!]] : [];
  });
}

interface TakenPart {
  readonly name: string;
  readonly source: string;
  readonly exported: boolean;
}

function takenPartsOf(content: string): TakenPart[] {
  const destructuring = new RegExp(PARTS_DESTRUCTURING, 'gu');
  const destructuredEntry = new RegExp(DESTRUCTURED_ENTRY, 'u');
  return [...content.matchAll(destructuring)].flatMap(([, exportKeyword, pattern, parts]) =>
    pattern!.split(',').flatMap((written): TakenPart[] => {
      const [, key, renamed] = destructuredEntry.exec(written) ?? [];
      return key === undefined ? [] : [{ name: renamed ?? key, source: `${parts!}.${key}`, exported: exportKeyword !== undefined }];
    }),
  );
}

function importedNamesOf(content: string): string[] {
  const importClause = /^[ \t]*import\s+([^'"`;]+?)\s+from\b/gm;
  const originalName = new RegExp(String.raw`${IDENT}\s+as\s+`, 'gu');
  return [...content.matchAll(importClause)].flatMap(([, clause]) => clause!.replace(originalName, '').match(new RegExp(IDENT, 'gu')) ?? []);
}

interface Declared {
  readonly name: string;
  readonly textAfterName: string;
}

function bindingCountsOf(contents: readonly string[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const name of contents.flatMap((content) => [...namedBindingsOf(content), ...destructuredBindingsOf(content)])) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

function namedBindingsOf(content: string): string[] {
  const named = new RegExp(String.raw`\b(?:const|let|var|function|class)\s+(${IDENT})`, 'gu');
  return [...content.matchAll(named)].map((match) => match[1]!);
}

// Every identifier of the pattern but the property keys, a default value too: a name counted in doubt only leaves it as written.
function destructuredBindingsOf(content: string): string[] {
  const pattern = /\b(?:const|let|var)\s+(?=[{[])/g;
  const propertyKey = new RegExp(String.raw`${IDENT}\s*:`, 'gu');
  return [...content.matchAll(pattern)].flatMap((match) => {
    const opening = match.index + match[0].length;
    const bound = content.slice(opening, closingOf(content, opening) + 1).replace(propertyKey, '');
    return bound.match(new RegExp(IDENT, 'gu')) ?? [];
  });
}

function topLevelConstantsOf(content: string): Declared[] {
  const constant = new RegExp(String.raw`^(?:export\s+)?const\s+(${IDENT})`, 'gmu');
  return [...content.matchAll(constant)].map((match) => ({ name: match[1]!, textAfterName: content.slice(match.index + match[0].length) }));
}

function constantSlicesOf(constants: readonly Declared[]): [string, string][] {
  const derivedFrom = new RegExp(`^${DERIVED_FROM}`, 'u');
  return constants.flatMap(({ name, textAfterName }) => {
    const source = derivedFrom.exec(textAfterName)?.[1];
    return source === undefined ? [] : [[name, source]];
  });
}

function fieldSlicesOf(classes: readonly Declared[], constants: readonly Declared[]): [string, string][] {
  const bodies = new Map(classes.map(({ name, textAfterName }) => [name, classBodyOf(textAfterName)]));
  const instance = new RegExp(String.raw`^(?:\s*:[^=;]+)?\s*=\s*(?:new\s+)?(${IDENT})(?:\.create)?\s*\(`, 'u');
  return constants.flatMap(({ name: holder, textAfterName }) => {
    const body = bodies.get(instance.exec(textAfterName)?.[1] ?? '');
    return body === undefined ? [] : slicesOfFields(body, holder);
  });
}

function slicesOfFields(classBody: string, holder: string): [string, string][] {
  const field = new RegExp(String.raw`\breadonly\s+(${IDENT})${DERIVED_FROM}`, 'gu');
  return [...classBody.matchAll(field)].map((match) => [`${holder}.${match[1]!}`, match[2]!.replace(/^this\./, `${holder}.`)]);
}

function classesOf(content: string): Declared[] {
  const declaredClass = new RegExp(String.raw`\bclass\s+(${IDENT})`, 'gu');
  return [...content.matchAll(declaredClass)].map((match) => ({ name: match[1]!, textAfterName: content.slice(match.index + match[0].length) }));
}

// The braces of `extends Systems.Cache.with({ … })` come before the body: a parenthesis is skipped whole.
function classBodyOf(textAfterName: string): string {
  for (let index = 0; index < textAfterName.length; index++) {
    if (textAfterName[index] === '{') return textAfterName.slice(index, closingOf(textAfterName, index) + 1);
    if (textAfterName[index] === '(') index = Math.max(index, closingOf(textAfterName, index));
  }
  return '';
}
