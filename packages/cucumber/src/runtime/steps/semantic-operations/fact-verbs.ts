import { type SemanticFamily } from '@semantic-cucumber/system';
import { PhraseStep } from '../phrase-step';
import { checkOf, nameOf } from './refusals';

/** A kind of change in a table, each read through its facet. */
export type ChangeGenre = 'created' | 'updated' | 'removed';

// Only a change of stored data can be asserted without saying what changed: an absence is written `not.…`, and reads everything.
export const VERBS_ON_STORED_DATA: ReadonlySet<string> = new Set(['changedIn', 'createdIn', 'updatedIn', 'removedFrom']);

/** The verb each family is read by: what a refusal names instead, under `.not` for an absence. */
const VERBS_OF_FAMILY: Readonly<Record<SemanticFamily, { readonly presence: string; readonly what: string }>> = {
  stored: { presence: 'changedIn', what: 'what the application stored' },
  call: { presence: 'requested', what: 'a call an external API receives' },
  message: { presence: 'sent', what: 'a message the application sends' },
  shown: { presence: 'appears', what: 'what the screen shows' },
  state: { presence: 'holdsIn', what: 'what holds now' },
};

/**
 * The verb says what happened to the target, so it must be of the target's family. A composite whose parts differ
 * has none: one verb would claim them all, when the fact is one check per family.
 */
export function requireFamily(step: PhraseStep, verb: string, target: unknown, family: SemanticFamily): void {
  const carried = (target as { semanticFamily?: SemanticFamily } | null)?.semanticFamily;
  if (carried === family) return;
  const name = nameOf(target);
  if (carried === undefined) {
    const parts = (target as { leaves?: readonly { semanticFamily?: SemanticFamily }[] } | null)?.leaves ?? [];
    const families = [...new Set(parts.map((part) => part.semanticFamily).filter((part): part is SemanticFamily => part !== undefined))];
    if (families.length > 1) {
      throw new Error(
        `${checkOf(step, verb)}(${name}, …): "${name}" groups ${families.map((part) => VERBS_OF_FAMILY[part].what).join(' and ')}: ` +
          `write one check per family, ${families.map((part) => `.${verbOf(part, verb)}(…)`).join('')}.`,
      );
    }
    throw new Error(
      `${checkOf(step, verb)}(${name}, …): "${name}" carries no semantic family, so nothing says what happened to it. ` +
        'Declare it with a family of Systems, or derive it from one.',
    );
  }
  throw new Error(
    `${checkOf(step, verb)}(${name}, …): "${name}" is ${VERBS_OF_FAMILY[carried].what}. Write .${verbOf(carried, verb)}(${name}, …).`,
  );
}

function verbOf(family: SemanticFamily, verb: string): string {
  const presence = VERBS_OF_FAMILY[family].presence;
  return verb.startsWith('not.') && family !== 'state' ? `not.${presence}` : presence;
}

/**
 * The route, the storage and the cookies read what is there now, as an element read as it stands does, but they are on
 * no page: comparing them between the start of the When and the check would call a cookie whose value changed one gone
 * and one new.
 */
export function requireOnScreen(step: PhraseStep, verb: string, target: unknown): void {
  if (isPageElement(target)) return;
  const name = nameOf(target);
  throw new Error(
    `${checkOf(step, verb)}(${name}, …): "${name}" is not an element of a page: it reads what the browser holds now. ` +
      `Write .holdsIn(${name}, …): what it holds at the check.`,
  );
}

export function isPageElement(target: unknown): boolean {
  return (target as { screen?: { projection?: unknown } } | null)?.screen?.projection !== undefined;
}

/** An element of a page is read by the screen verbs, never by the verb of a system. */
export function refusePageElement(step: PhraseStep, element: unknown): void {
  if (!isPageElement(element)) return;
  const name = nameOf(element);
  throw new Error(
    `${checkOf(step, 'holdsIn')}(${name}, …): "${name}" is an element of a page, which the screen verbs read. ` +
      `Write .shown(${name}, …), or .appears(${name}, …) and .disappears(${name}, …) for what changed on it.`,
  );
}

/** The facet of this kind of change: the verb takes the place, a facet is already what changed. */
export function facetOf(step: PhraseStep, verb: string, genre: ChangeGenre, table: unknown): unknown {
  const place = table as Record<string, unknown>;
  const name = nameOf(table);
  if (!('created' in place) && !('removed' in place)) {
    throw new Error(
      `${checkOf(step, verb)}(${name}, …): "${name}" is already what changed. Give the table itself: the verb says what changed in it.`,
    );
  }
  if (!(genre in place)) {
    throw new Error(
      `${checkOf(step, verb)}(${name}, …): "${name}" declares no key, so an update cannot be told from a removal and a ` +
        'creation. Declare its key, or check .createdIn and .removedFrom.',
    );
  }
  return place[genre];
}

/**
 * `changedIn` reads what changed in a place it is given whole; a call, a message or a page journal has its own verb,
 * and a facet of a table is the kind of change, said by the verb on the table.
 */
export function refuseNotTheWholePlace(step: PhraseStep, verb: string, target: unknown): void {
  const family = (target as { semanticFamily?: SemanticFamily } | null)?.semanticFamily;
  if (family !== undefined && family !== 'stored') requireFamily(step, verb, target, 'stored');
  const facet = /^(.*)\.(created|updated|removed)$/.exec(nameOf(target));
  if (family !== 'stored' || facet === null || 'created' in (target as object)) return;
  const kind = CHANGE_VERBS[facet[2] as ChangeGenre];
  throw new Error(
    `${checkOf(step, verb)}(${nameOf(target)}, …): a facet is the kind of change, said by the verb on the table: ` +
      `write .${verb === 'not.changedIn' ? kind.absent : kind.present}(${facet[1]}, …).`,
  );
}

const CHANGE_VERBS: Readonly<Record<ChangeGenre, { readonly present: string; readonly absent: string }>> = {
  created: { present: 'createdIn', absent: 'not.createdIn' },
  updated: { present: 'updatedIn', absent: 'not.updatedIn' },
  removed: { present: 'removedFrom', absent: 'not.removedFrom' },
};
