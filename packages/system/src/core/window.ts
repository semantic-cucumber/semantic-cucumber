import type { Observable } from './system';

/**
 * The cucumber package holds the window (the mark taken when a `When` block starts) and this package must not depend
 * on it: nothing crosses at runtime. Hence this anchor, filled in the right direction, cucumber to system.
 */
export type WindowReader = <D>(system: Observable<unknown, D>) => Promise<D>;

let reader: WindowReader | undefined;

/** Called by `observeEffects()`. Until then a view asking for its delta throws rather than read the whole journal. */
export function useWindow(read: WindowReader): void {
  reader = read;
}

/** For tests, which must not leak into each other. */
export function forgetWindow(): void {
  reader = undefined;
}

/** Lets a view's methods (`mailbox.sentTo(…)`) stay scoped to the current `When` without receiving the delta. */
export function changedDuringAct<D>(system: Observable<unknown, D>): Promise<D> {
  if (reader === undefined) throw notObserving(system.name);

  return reader(system);
}

function notObserving(name: string): Error {
  return new Error(
    `No observation in progress: "${name}" cannot tell what changed. ` +
      'A view scoped to an act can only be read from a check of a Then.Fact, and ' +
      'observation must be enabled — call initSemantics() in the support code.',
  );
}
