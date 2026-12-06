import type { ReportAddressCodec } from './report-address';
import type { PageNavigation, ReportAddress } from './page-link';

type Translate = (key: string, params?: Record<string, unknown>) => string;

export interface ReportNavigation extends PageNavigation {
  readonly miss: (what: string) => void;
  readonly read: () => ReportAddress;
  readonly inLanguage: (lang: string) => { readonly search: string; readonly hash: string };
  readonly start: () => void;
}

/**
 * The address is the state of the report's navigation: each gesture records it, a reload, a link or Back applies it.
 * Recording waits for the page to be built (`start`): the first renders must not erase the address.
 */
export function createReportNavigation(window: Window, codec: ReportAddressCodec, translateOf: () => Translate): ReportNavigation {
  const { document, history, location } = window;
  const describers: (() => ReportAddress | undefined)[] = [];
  const appliers: ((address: ReportAddress) => void)[] = [];
  const misses: string[] = [];
  let quiet = true;
  let pending: { push: boolean } | null = null;
  // Where the reader had scrolled on each address left: Back brings them there, not to the top.
  const scrolledAt = new Map<string, number>();
  const read = (): ReportAddress => ({ ...codec.read(location.search, location.hash) });
  const described = (): ReportAddress => Object.assign({}, ...describers.map((describe) => describe() ?? {}));

  function write(push: boolean): void {
    const kept = read();
    const address: ReportAddress = { ...described(), ...(kept.lang ? { lang: kept.lang } : {}), ...(kept.embed ? { embed: kept.embed } : {}) };
    const hash = codec.write(address as Parameters<ReportAddressCodec['write']>[0]);
    if (hash === location.hash) return;
    try {
      history[push ? 'pushState' : 'replaceState'](null, '', hash || location.href.split('#')[0]);
    } catch {
      // A page opened where the history cannot be written keeps its address as it is.
    }
  }

  // One gesture often makes several records (a tab, then a pick): they make a single entry of the history.
  function record(push: boolean): void {
    if (quiet) return;
    if (pending !== null) {
      pending.push = pending.push || push;
      return;
    }
    pending = { push };
    void Promise.resolve().then(() => {
      const asked = pending!.push;
      pending = null;
      if (!quiet) write(asked);
    });
  }

  function apply(requested: ReportAddress): void {
    // Embedded, the view asked is the one embedded.
    const address = requested.embed ? { ...requested, view: requested.embed } : requested;
    quiet = true;
    misses.length = 0;
    try {
      appliers.forEach((applyOne) => applyOne(address));
    } finally {
      quiet = false;
    }
    if (address.embed) embed(address);
    else showMisses();
    // The screens the address changed draw again on the next microtask: written now, it would say them as they were.
    record(false);
  }

  function message(text: string): HTMLElement {
    const paragraph = document.createElement('p');
    paragraph.className = 'embed-message';
    paragraph.textContent = text;
    return paragraph;
  }

  // Only the scenario's view stays: no header, no tab, no picker. The dialogs it opens (a payload, a capture enlarged)
  // live beside it in the body and stay usable; nothing leads elsewhere in the report.
  function embed(address: ReportAddress): void {
    const translate = translateOf();
    document.documentElement.dataset.embed = address.embed;
    // A dialog declared inside the report's container would open in a hidden parent.
    document.querySelectorAll('dialog').forEach((dialog) => {
      if (dialog.parentElement !== document.body) document.body.append(dialog);
    });
    let root = document.getElementById('embedRoot');
    if (root === null) {
      root = document.createElement('main');
      root.id = 'embedRoot';
      root.className = 'embed-root';
      document.body.prepend(root);
    }
    if (!address.scenario || misses.length > 0) root.replaceChildren(message(translate('embed.noScenario', { scenario: address.scenario || '—' })));
    else if (described().view !== address.embed)
      root.replaceChildren(message(translate('embed.noView', { view: translate(`view.${address.embed}`), scenario: address.scenario })));
    else root.replaceChildren(document.getElementById('boxFit')!, document.getElementById('usecaseBox')!);
  }

  function showMisses(): void {
    let banner = document.getElementById('navMiss');
    if (misses.length === 0) {
      banner?.remove();
      return;
    }
    if (banner === null) {
      banner = document.createElement('div');
      banner.id = 'navMiss';
      banner.className = 'nav-miss';
      document.body.prepend(banner);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', '×');
    close.textContent = '×';
    close.addEventListener('click', () => banner!.remove());
    banner.replaceChildren(document.createTextNode(translateOf()('address.notFound', { what: misses.join(', ') })), close);
  }

  return {
    read,
    inLanguage: (lang) => codec.inLanguage(location.search, location.hash, lang),
    describe: (describe) => {
      describers.push(describe);
    },
    onApply: (applyOne) => {
      appliers.push(applyOne);
    },
    record,
    miss: (what) => {
      misses.push(what);
    },
    start: () => {
      try {
        history.scrollRestoration = 'manual';
      } catch {
        // A history that keeps its own restoration leaves the scroll to the browser.
      }
      // Read as the reader scrolls: by the time a click records its address, the view it opens may have scrolled already.
      window.addEventListener('scroll', () => scrolledAt.set(location.hash, window.scrollY), { passive: true });
      apply(read());
      window.addEventListener('popstate', () => {
        const scrolled = scrolledAt.get(location.hash);
        apply(read());
        // After the views are drawn back: before, the page is not yet as tall as it was.
        if (typeof scrolled === 'number') window.requestAnimationFrame(() => window.scrollTo(0, scrolled));
      });
    },
  };
}
