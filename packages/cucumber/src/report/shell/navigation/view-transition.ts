interface TransitionDocument {
  readonly startViewTransition?: (change: () => void) => unknown;
}

/** Makes a change to the page through a view transition where the browser offers one, the change alone elsewhere. */
export function changedThroughTransition(change: () => void, page: Document = document): void {
  const start = (page as TransitionDocument).startViewTransition;
  if (typeof start === 'function') start.call(page, change);
  else change();
}
