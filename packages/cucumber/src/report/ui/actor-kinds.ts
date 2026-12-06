import type { ActorKind } from '../../analysis/declarations/actor-kinds';

/** The kinds of actor in the order the report shows them: the people first, then the triggers, the system last. */
export const ACTOR_KINDS_IN_ORDER: readonly ActorKind[] = ['human', 'anonymous', 'service', 'cron', 'consumer', 'webhook', 'system'];

const PEOPLE: readonly string[] = ['human', 'anonymous'];

export function isPersonKind(kind: string | undefined): boolean {
  return kind !== undefined && PEOPLE.includes(kind);
}

export type ActorSegment = 'human' | 'system' | 'none';

export const ACTOR_SEGMENTS: readonly ActorSegment[] = ['human', 'system', 'none'];

/** Where the report files an actor: with the people, with the systems, or apart when its kind is not known. */
export function actorSegmentOf(kind: string | undefined): ActorSegment {
  if (isPersonKind(kind)) return 'human';
  return kind ? 'system' : 'none';
}
