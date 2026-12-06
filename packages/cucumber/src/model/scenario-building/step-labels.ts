import type { StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { StepPattern } from '../../vocabulary/steps/step-pattern';

/**
 * « the {actor} email is unconfirmed » becomes « the email is unconfirmed ». A default, not an identity: two phrases
 * may set the same state in different words, and the name given in second position overrides it.
 */
export function derivedLabel(pattern: StepPattern): string {
  return String(pattern)
    .replace(/\((?:an?|the) \)/g, '')
    .replace(/\{[a-zA-Z][a-zA-Z0-9_]*\}/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * The scope a branch shows. A `ResourceInScope` phrase with a `{x:scope}` describes the resource, not a scope:
 * shown, it labelled every branch of a setup — lists and opens included — with "a pending request {hash} on
 * order {order}"; the relation, in or out of scope, already says what counts.
 */
export function shownScopeLabel(declaration: StepDeclaration): string | undefined {
  if (declaration.scopeLabel !== undefined) return declaration.scopeLabel;
  return declaration.operation === 'ResourceInScope' ? undefined : scopeLabelOf(declaration.pattern);
}

/** A variable scope as its phrase reads, placeholders by their names: `{customer} has access to order {order}`. */
function scopeLabelOf(pattern: StepPattern): string {
  return String(pattern)
    .replace(/\((?:an?|the) \)/g, '')
    .replace(/\{([a-zA-Z][a-zA-Z0-9_]*):[^}]*\}/g, '{$1}')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
