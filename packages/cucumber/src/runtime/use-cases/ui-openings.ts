import type { Actor } from '../actors/actor';

/** One play of a use case's exec: the same use case played twice in an act is two plays. */
export interface UseCasePlay {
  readonly description: string;
}

interface UiUseCaseInProgress extends UseCasePlay {
  opened: boolean;
}

const inProgress = new WeakMap<Actor, UiUseCaseInProgress>();
// Gestures play one after another in a scenario: one use case of the screen plays at a time, whoever its actor.
let playing: string | undefined;

/**
 * A use case of the screen starts by opening its page: a gesture before it would act on whatever page the previous
 * scenario or a Given left, and the use case would not say where it starts.
 */
export const uiOpenings = {
  async during<R>(actor: Actor, description: string, exec: () => R | Promise<R>): Promise<R> {
    inProgress.set(actor, { description, opened: false });
    const before = playing;
    playing = description;
    try {
      return await exec();
    } finally {
      inProgress.delete(actor);
      playing = before;
    }
  },

  markOpened(actor: Actor): void {
    const current = inProgress.get(actor);
    if (current !== undefined) current.opened = true;
  },

  playing(): string | undefined {
    return playing;
  },

  playOf(actor: Actor): UseCasePlay | undefined {
    return inProgress.get(actor);
  },

  useCaseOf(actor: Actor): string | undefined {
    return inProgress.get(actor)?.description;
  },

  refuseBeforeOpening(actor: Actor): void {
    const current = inProgress.get(actor);
    if (current !== undefined && !current.opened) throw gestureBeforeOpening(current.description);
  },
};

function gestureBeforeOpening(description: string): Error {
  return new Error(
    `The use case "${description}" makes a gesture before opening a page: start its exec with customer.open(<page>), ` +
      'so that it says where it starts.',
  );
}
