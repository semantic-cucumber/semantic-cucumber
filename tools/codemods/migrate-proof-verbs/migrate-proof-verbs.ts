import ts from 'typescript';
import type { SemanticFamily } from '../../../packages/system/src/core/system';
import type { FamilyOf } from './target-families';

/**
 * The 105 switch: the verb of a check follows the semantic family of its target. A facet of a table gives its kind of
 * change to the verb and the table becomes the place; a call is requested, a message sent, a page journal shown;
 * a toaster's present reading is `.visible`. Only the verb and the target change.
 */

export interface Migration {
  readonly content: string;
  readonly migrated: number;
  /** What the codemod will not decide, with where it is. */
  readonly manual: readonly string[];
}

export interface ProofVerbsOptions {
  readonly familyOf: FamilyOf;
  readonly file?: string;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** The verb and the target a check is written again with, or why a person must. */
type Rewrite = { readonly verb: string; readonly target: string } | { readonly manual: string } | undefined;

const FORMER_VERBS = new Set(['changedIn', 'unchangedIn', 'requestedIn', 'holdsIn']);
const TARGET = /^[\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*$/u;
const FACET = /^(.*\.(?:tables|collections|keys)\.[\p{L}\p{N}_$]+)\.(created|updated|removed)$/u;

const CHANGE_VERBS: Readonly<Record<string, { readonly present: string; readonly absent: string }>> = {
  created: { present: 'createdIn', absent: 'notCreatedIn' },
  updated: { present: 'updatedIn', absent: 'notUpdatedIn' },
  removed: { present: 'removedFrom', absent: 'notRemovedFrom' },
};

const VERBS_OF_FAMILY: Partial<Readonly<Record<SemanticFamily, { readonly present: string; readonly absent: string }>>> = {
  call: { present: 'requested', absent: 'notRequested' },
  message: { present: 'sent', absent: 'notSent' },
  shown: { present: 'shown', absent: 'notShown' },
};

export function migrateProofVerbs(source: string, { familyOf, file = 'steps.ts' }: ProofVerbsOptions): Migration {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Edit[] = [];
  const manual: string[] = [];
  let migrated = 0;

  const where = (node: ts.Node) => `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`;

  const visit = (node: ts.Node): void => {
    const check = checkOf(node);
    if (check !== undefined) {
      const { verb, target, call } = check;
      const rewrite = rewriteOf(verb, target.getText(tree), call, familyOf);
      if (rewrite !== undefined && 'manual' in rewrite) manual.push(`${where(call)}  ${rewrite.manual}`);
      else if (rewrite !== undefined) {
        if (rewrite.verb !== verb.text) edits.push({ start: verb.getStart(tree), end: verb.getEnd(), text: rewrite.verb });
        if (rewrite.target !== target.getText(tree)) edits.push({ start: target.getStart(tree), end: target.getEnd(), text: rewrite.target });
        migrated += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);

  return { content: applyEdits(source, edits), migrated, manual };
}

/** A check written with a former verb: `.changedIn(target, …)`. */
function checkOf(node: ts.Node): { verb: ts.Identifier; target: ts.Expression; call: ts.CallExpression } | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return undefined;
  const verb = node.expression.name;
  const [target] = node.arguments;
  if (!ts.isIdentifier(verb) || !FORMER_VERBS.has(verb.text) || target === undefined) return undefined;
  return { verb, target, call: node };
}

function rewriteOf(verb: ts.Identifier, target: string, call: ts.CallExpression, familyOf: FamilyOf): Rewrite {
  if (!TARGET.test(target)) return verb.text === 'holdsIn' ? undefined : { manual: `${verb.text}(${target}, …): a computed target, whose family is read by a person` };
  if (verb.text === 'holdsIn') return presentReadingOf(target, familyOf);

  const family = familyOf(target);
  if (family === undefined) return { manual: `${verb.text}(${target}, …): no declaration says what ${target} is; write its verb by hand` };
  const absent = verb.text === 'unchangedIn';

  if (verb.text === 'requestedIn' && call.arguments.slice(1).some((argument) => ts.isArrowFunction(argument) || ts.isFunctionExpression(argument))) {
    return { manual: `requestedIn(${target}, callback): its callback returns the parameters, one of ${verbFor(family, false)} asserts the requests` };
  }
  if (family === 'stored') {
    const facet = FACET.exec(target);
    if (facet === null) return undefined;
    const kind = CHANGE_VERBS[facet[2] ?? ''];
    return kind === undefined ? undefined : { verb: absent ? kind.absent : kind.present, target: facet[1] ?? target };
  }
  const verbs = VERBS_OF_FAMILY[family];
  if (verbs === undefined) return { manual: `${verb.text}(${target}, …): ${target} shows what holds now, read by .holdsIn` };
  return { verb: absent ? verbs.absent : verbs.present, target };
}

/** `Layout.toasts.shown` read what a toaster shows now: `shown` is now the verb of what appeared, the reading `.visible`. */
function presentReadingOf(target: string, familyOf: FamilyOf): Rewrite {
  if (!target.endsWith('.shown')) return undefined;
  const journal = target.slice(0, -'.shown'.length);
  return familyOf(journal) === 'shown' ? { verb: 'holdsIn', target: `${journal}.visible` } : undefined;
}

function verbFor(family: SemanticFamily, absent: boolean): string {
  const verbs = VERBS_OF_FAMILY[family];
  return verbs === undefined ? 'holdsIn' : absent ? verbs.absent : verbs.present;
}

function applyEdits(source: string, edits: readonly Edit[]): string {
  return [...edits].sort((a, b) => b.start - a.start).reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}
