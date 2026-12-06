/**
 * Folding an application's projects away, kept in the browser: a reader's view, not a fact of the projects. Where one
 * application is the page's, the others start folded: the rail lists every project of the machine. What
 * the reader folded or opened by hand wins; the current application always shows.
 */
const FOLDED = 'semantic-cucumber.folded';
const OPENED = 'semantic-cucumber.opened';

/** What the reader folded and opened by hand, by application. */
export interface ReaderFolds {
  readonly folded: readonly string[];
  readonly opened: readonly string[];
}

export function readerFolds(storage: () => Pick<Storage, 'getItem'>): ReaderFolds {
  let folded: string[] = [];
  let opened: string[] = [];
  try {
    folded = JSON.parse(storage().getItem(FOLDED) || '[]') as string[];
    opened = JSON.parse(storage().getItem(OPENED) || '[]') as string[];
  } catch {
    // Unreadable or unavailable, what was read stands.
  }
  return { folded, opened };
}

/** Whether an application starts folded: never the current one; one folded by hand; any other when one is current, unless opened by hand. */
export function startsFolded(application: { readonly name: string; readonly current: boolean }, oneApplicationCurrent: boolean, folds: ReaderFolds): boolean {
  if (application.current) return false;
  return folds.folded.includes(application.name) || (oneApplicationCurrent && !folds.opened.includes(application.name));
}

/** The reader's folds once `application` is folded or opened by hand. */
export function foldsAfter(folds: ReaderFolds, application: string, folded: boolean): ReaderFolds {
  const without = (names: readonly string[]) => names.filter((name) => name !== application);
  return folded
    ? { folded: [...without(folds.folded), application], opened: without(folds.opened) }
    : { folded: without(folds.folded), opened: [...without(folds.opened), application] };
}

export function keepFolds(storage: () => Pick<Storage, 'setItem'>, folds: ReaderFolds): void {
  try {
    storage().setItem(FOLDED, JSON.stringify(folds.folded));
    storage().setItem(OPENED, JSON.stringify(folds.opened));
  } catch {
    // A browser that keeps nothing still folds the page shown.
  }
}
