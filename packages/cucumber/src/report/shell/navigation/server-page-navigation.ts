import type { PageBridge } from './page-bridge';
import type { PageNavigation, ReportAddress } from './page-link';

/** A page of the server says what it shows in its fragment: `#history/cases`, a part of the page and what it shows of it. */
export function hashOfAddress(address: ReportAddress): string {
  const parts = Object.entries(address).flatMap(([part, shown]) => (shown === undefined ? [] : [shown === '' ? part : `${part}/${shown}`]));
  return parts.length === 0 ? '' : `#${parts.join('&')}`;
}

export function addressOfHash(hash: string): ReportAddress {
  const fragment = hash.replace(/^#/, '');
  if (fragment === '') return {};
  return Object.fromEntries(
    fragment.split('&').map((part) => {
      const at = part.indexOf('/');
      // `history/`, its slash followed by nothing, is not `history`: read as written, it is written back as read.
      return at === -1 || at === part.length - 1 ? [part, ''] : [part.slice(0, at), part.slice(at + 1)];
    }),
  );
}

/**
 * The navigation of a page of the server, by the same contract as the report's: its address is its fragment, which a
 * reload, a link or Back applies to its screens, and which their gestures record. Quiet until started, once the screens
 * are taken over: their first renders must not erase the address the page was opened on.
 */
export function serverPageNavigation(window: Window): PageNavigation & { readonly start: () => void } {
  const describers: (() => ReportAddress)[] = [];
  const appliers: ((address: ReportAddress) => void)[] = [];
  let quiet = true;
  let pending: { push: boolean } | null = null;
  const described = (): ReportAddress => Object.assign({}, ...describers.map((describe) => describe()));
  const write = (push: boolean): void => {
    const hash = hashOfAddress(described());
    if (hash === window.location.hash) return;
    // An address that says nothing leaves an empty fragment, as a fragment set to nothing does.
    window.history[push ? 'pushState' : 'replaceState'](null, '', hash || '#');
  };
  const apply = (): void => {
    // A gesture's record still waiting is written first: the address applied is read after it.
    if (pending !== null) {
      const asked = pending.push;
      pending = null;
      write(asked);
    }
    const address = addressOfHash(window.location.hash);
    quiet = true;
    try {
      appliers.forEach((applyOne) => applyOne(address));
    } finally {
      quiet = false;
    }
  };
  return {
    describe: (describe) => describers.push(describe),
    onApply: (applyOne) => appliers.push(applyOne),
    // One gesture often records several times: they make a single entry of the history.
    record: (push) => {
      if (quiet) return;
      if (pending !== null) {
        pending.push = pending.push || push;
        return;
      }
      pending = { push };
      queueMicrotask(() => {
        if (pending === null) return;
        const asked = pending.push;
        pending = null;
        if (!quiet) write(asked);
      });
    },
    start: () => {
      apply();
      window.addEventListener('hashchange', apply);
    },
  };
}

/**
 * The bridge a page of the server sets lends no navigation of its own: the server pages' script lends it this one,
 * which is code, rather than the page writing it as source into its bridge.
 */
export function lendServerPageNavigation(bridge: PageBridge, window: Window): void {
  (bridge as { navigation?: PageBridge['navigation'] }).navigation ??= serverPageNavigation(window);
}
