import { useLayoutEffect, useRef } from 'preact/hooks';
import { usePageContext } from '../start/page-context';

/** What the page shows, as its address says it: the view, the scenario, the problem filtered on… */
export type ReportAddress = Readonly<Record<string, string | undefined>>;

/** The navigation of the page, which keeps its address and its history. */
export interface PageNavigation {
  readonly describe: (describer: () => ReportAddress) => void;
  readonly onApply: (applier: (address: ReportAddress) => void) => void;
  readonly record: (push: boolean) => void;
  /** Says the address named something the page does not hold; a page that never says it lends none. */
  readonly miss?: (what: string) => void;
}

/** A page that keeps no address: a page of the server, a screen rendered in Node. */
export const NO_NAVIGATION: PageNavigation = { describe: () => undefined, onApply: () => undefined, record: () => undefined };

/** The commands the screens lend the page, by name. */
export type PageCommands = Record<string, ((...args: unknown[]) => unknown) | undefined>;

/**
 * A screen says to the navigation what it shows and shows again an address it applies; it records its gestures through
 * what this returns. A screen lives as long as its page: the navigation keeps what it was given.
 */
export function useAddress(describe: () => ReportAddress, apply: (address: ReportAddress) => void): (push: boolean) => void {
  const { navigation } = usePageContext();
  const latest = useRef({ describe, apply });
  latest.current = { describe, apply };
  useLayoutEffect(() => {
    navigation.describe(() => latest.current.describe());
    navigation.onApply((address) => latest.current.apply(address));
  }, [navigation]);
  return navigation.record;
}

/** A command the page calls by its name, lent while the screen is there: called before or after, it does nothing. */
export function useCommand<Args extends unknown[]>(name: string, run: (...args: Args) => unknown): void {
  const { commands } = usePageContext();
  const latest = useRef(run);
  latest.current = run;
  useLayoutEffect(() => {
    const lent = (...args: Args) => latest.current(...args);
    commands[name] = lent as PageCommands[string];
    return () => {
      if (commands[name] === lent) delete commands[name];
    };
  }, [commands, name]);
}
