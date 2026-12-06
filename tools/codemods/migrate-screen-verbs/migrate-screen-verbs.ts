import ts from 'typescript';
import type { FamilyOf } from '../migrate-proof-verbs/target-families';

/**
 * The 176 switch: an absence is `.not` before the verb it denies; what a toaster noted during the When is what
 * appears; what a page element shows at the check is `.shown`, the browser and the systems keeping `.holdsIn`. Only
 * the verb, the target and a presence marker change.
 */

export interface Migration {
  readonly content: string;
  readonly migrated: number;
  /** What the codemod will not decide, with where it is. */
  readonly manual: readonly string[];
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

const NAMED_NEGATIONS: Readonly<Record<string, string>> = {
  notCreatedIn: 'not.createdIn',
  notUpdatedIn: 'not.updatedIn',
  notRemovedFrom: 'not.removedFrom',
  unchangedIn: 'not.changedIn',
  notRequested: 'not.requested',
  notSent: 'not.sent',
};

const TARGET = /^[\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*$/u;
const PRESENT_READING = /^(.*)\.(?:visible|shown)$/u;

export function migrateScreenVerbs(source: string, { familyOf, file = 'steps.ts' }: { readonly familyOf: FamilyOf; readonly file?: string }): Migration {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Edit[] = [];
  const manual: string[] = [];
  let migrated = 0;
  const where = (node: ts.Node): string => `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`;

  const visit = (node: ts.Node): void => {
    const check = checkOf(node);
    if (check !== undefined) {
      const rewrite = rewriteOf(check, tree, familyOf);
      if (rewrite !== undefined && 'manual' in rewrite) manual.push(`${where(check.call)}  ${rewrite.manual}`);
      else if (rewrite !== undefined) {
        edits.push(...rewrite.edits);
        migrated += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);

  return { content: applyEdits(source, edits), migrated, manual };
}

interface Check {
  readonly verb: ts.Identifier;
  readonly target: ts.Expression;
  readonly call: ts.CallExpression;
}

function checkOf(node: ts.Node): Check | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return undefined;
  const verb = node.expression.name;
  const [target] = node.arguments;
  if (!ts.isIdentifier(verb) || target === undefined) return undefined;
  return { verb, target, call: node };
}

type Rewrite = { readonly edits: readonly Edit[] } | { readonly manual: string } | undefined;

function rewriteOf({ verb, target, call }: Check, tree: ts.SourceFile, familyOf: FamilyOf): Rewrite {
  const named = NAMED_NEGATIONS[verb.text];
  if (named !== undefined) return { edits: [renamed(verb, tree, named)] };
  if (verb.text !== 'shown' && verb.text !== 'notShown' && verb.text !== 'holdsIn') return undefined;
  const written = target.getText(tree);
  if (!TARGET.test(written)) return undefined;
  if (verb.text === 'holdsIn') return elementReading(call, verb, target, tree, familyOf);
  const family = familyOf(written);
  if (family === 'shown') return { edits: [renamed(verb, tree, verb.text === 'shown' ? 'appears' : 'not.appears')] };
  if (family === undefined) return { manual: `${verb.text}(${written}, …): no declaration says whether ${written} is a toaster or an element; write its verb by hand` };
  return undefined;
}

/** `.holdsIn` on a page element, or on what a toaster shows now: `.shown`, the marker said by the verb. */
function elementReading(call: ts.CallExpression, verb: ts.Identifier, target: ts.Expression, tree: ts.SourceFile, familyOf: FamilyOf): Rewrite {
  const written = target.getText(tree);
  const toaster = PRESENT_READING.exec(written)?.[1];
  const readsToaster = toaster !== undefined && familyOf(toaster) === 'shown';
  if (!readsToaster && (familyOf(written) !== 'state' || written.startsWith('Browser.'))) return undefined;
  const marker = presenceMarkerOf(call.arguments.at(-1), tree);
  const edits: Edit[] = [renamed(verb, tree, marker === 'hidden' ? 'not.shown' : 'shown')];
  if (readsToaster) edits.push({ start: target.getStart(tree), end: target.getEnd(), text: toaster });
  if (marker !== undefined) {
    const last = call.arguments.at(-1)!;
    const before = call.arguments.at(-2)!;
    edits.push({ start: before.getEnd(), end: last.getEnd(), text: '' });
  }
  return { edits };
}

function presenceMarkerOf(argument: ts.Expression | undefined, tree: ts.SourceFile): 'visible' | 'hidden' | undefined {
  const text = argument?.getText(tree).replace(/\s+/g, '');
  if (text === 'Asserts.visible()') return 'visible';
  if (text === 'Asserts.hidden()') return 'hidden';
  return undefined;
}

function renamed(verb: ts.Identifier, tree: ts.SourceFile, text: string): Edit {
  return { start: verb.getStart(tree), end: verb.getEnd(), text };
}

function applyEdits(source: string, edits: readonly Edit[]): string {
  return [...edits].sort((a, b) => b.start - a.start).reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}
