import type { ActorKind } from '../../../../analysis/declarations/actor-kinds';
import type { HttpAccess } from '../../../../vocabulary/outcome-kind';
import type { AccessSignal, Right } from '../model';

/** What the run says against a declared access, and the trigger it said it on. */
export interface AccessFinding {
  readonly signal: AccessSignal;
  readonly trigger?: string;
}

interface JudgedCase {
  readonly kind: string;
  readonly covered: boolean;
  readonly trigger?: string;
}

/** A use case seen through its entries: the access of each, and the rights the scenarios that took it established. */
export interface DeclaredEntries {
  readonly accessOf: (trigger: string | undefined) => HttpAccess | undefined;
  readonly triggers: readonly (string | undefined)[];
  readonly rightsThrough: (trigger: string | undefined) => readonly Right[];
  readonly admitsWithoutCredentials: (trigger: string | undefined) => boolean;
}

/**
 * See `AccessSignal`. Each answer is set against the access of the entry that gave it: two entries of a use case are two
 * doors, and the access of one says nothing of the other. A possible leak is a 2xx too: without a token, it proves the
 * entry open whatever the scope.
 */
export function accessFindingOf(cases: readonly JudgedCase[], entries: DeclaredEntries, actorKinds: Readonly<Record<string, ActorKind>>): AccessFinding | undefined {
  const refusedOnPublic = cases.find((entry) => entry.kind === 'unauthenticated' && entry.covered && entries.accessOf(entry.trigger) === 'public');
  if (refusedOnPublic !== undefined) return findingOf('unauthenticatedOnPublic', refusedOnPublic.trigger);
  const openThrough = entries.triggers.filter(
    (trigger) => asksAToken(entries.accessOf(trigger)) && (letsThroughWithoutToken(entries.rightsThrough(trigger), actorKinds) || entries.admitsWithoutCredentials(trigger)),
  );
  if (openThrough.length > 0) return findingOf('openWithoutToken', openThrough[0]);
  // After the leak: a refusal of a signed-in caller says a right is asked, a caller without a token let through says worse.
  const refusedSignedIn = cases.find((entry) => entry.kind === 'forbidden' && entry.covered && entries.accessOf(entry.trigger) === 'authenticated');
  return refusedSignedIn === undefined ? undefined : findingOf('forbiddenOnAuthenticated', refusedSignedIn.trigger);
}

function asksAToken(access: HttpAccess | undefined): boolean {
  return access !== 'public' && access !== 'login';
}

function letsThroughWithoutToken(rights: readonly Right[], actorKinds: Readonly<Record<string, ActorKind>>): boolean {
  return rights.some((right) => (right.grant === 'allowed' || right.grant === 'possibleLeak') && actorKinds?.[right.actor] === 'anonymous');
}

function findingOf(signal: AccessSignal, trigger: string | undefined): AccessFinding {
  return trigger === undefined ? { signal } : { signal, trigger };
}
