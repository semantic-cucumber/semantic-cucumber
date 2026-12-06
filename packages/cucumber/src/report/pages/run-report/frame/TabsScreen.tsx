import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isFrontCorpus } from '../../../../model/judgements/project/front-facet';
import type { ReportModel } from '../../../../model/judgements/project/model';
import { useAddress, type ReportAddress } from '../../../shell/navigation/page-link';
import { usePageContext } from '../../../shell/start/page-context';

type Facet = 'back' | 'front';

interface Tab {
  readonly panel: string;
  /** The tab as the address names it: the back and the front name their summary alike. */
  readonly name: string;
  readonly facet: Facet;
  readonly icon: ComponentChildren;
}

const SUMMARY_ICON = (
  <svg viewBox="0 0 16 16">
    <path d="M2 14h12" />
    <rect x="3" y="8.2" width="2.4" height="4.6" />
    <rect x="6.8" y="4.6" width="2.4" height="8.2" />
    <rect x="10.6" y="9.4" width="2.4" height="3.4" />
  </svg>
);

const TABS: readonly Tab[] = [
  { panel: 'p-home', name: 'summary', facet: 'back', icon: SUMMARY_ICON },
  {
    panel: 'p-search',
    name: 'explorer',
    facet: 'back',
    icon: (
      <svg viewBox="0 0 16 16">
        <path d="M2.5 11l7-3.5 1.2 2.4-7 3.5z" />
        <path d="M9.5 7.5l2.2-1.1 1.1 2.2-2.2 1.1z" />
        <path d="M4 12.2L3 15M6.2 11.3L7.2 15" />
      </svg>
    ),
  },
  {
    panel: 'p-rights',
    name: 'rights',
    facet: 'back',
    icon: (
      <svg viewBox="0 0 16 16">
        <rect x="3.5" y="7" width="9" height="6.4" rx="1.2" />
        <path d="M5.6 7V5.3a2.4 2.4 0 0 1 4.8 0V7" />
      </svg>
    ),
  },
  { panel: 'p-front-home', name: 'summary', facet: 'front', icon: SUMMARY_ICON },
  {
    panel: 'p-front-uc',
    name: 'useCases',
    facet: 'front',
    icon: (
      <svg viewBox="0 0 16 16">
        <circle cx="5" cy="5" r="2.2" />
        <path d="M9 5h5M9 11h5" />
        <circle cx="5" cy="11" r="2.2" />
      </svg>
    ),
  },
  {
    panel: 'p-front-pages',
    name: 'pages',
    facet: 'front',
    icon: (
      <svg viewBox="0 0 16 16">
        <rect x="2" y="2" width="5" height="5" rx="1" />
        <rect x="9" y="2" width="5" height="5" rx="1" />
        <rect x="2" y="9" width="5" height="5" rx="1" />
        <rect x="9" y="9" width="5" height="5" rx="1" />
      </svg>
    ),
  },
  {
    panel: 'p-front-el',
    name: 'elements',
    facet: 'front',
    icon: (
      <svg viewBox="0 0 16 16">
        <rect x="2" y="2.5" width="12" height="3" rx="1" />
        <rect x="2" y="7" width="7" height="3" rx="1" />
        <rect x="2" y="11.5" width="9" height="2.5" rx="1" />
      </svg>
    ),
  },
  {
    panel: 'p-front-scn',
    name: 'scenarios',
    facet: 'front',
    icon: (
      <svg viewBox="0 0 16 16">
        <path d="M2 4h12M2 8h12M2 12h8" />
      </svg>
    ),
  },
];

const LABELS: Readonly<Record<string, string>> = {
  summary: 'tab.summary',
  useCases: 'tab.useCases',
  explorer: 'tab.explorer',
  rights: 'tab.rights',
  pages: 'tab.pages',
  elements: 'tab.elements',
  scenarios: 'tab.scenarios',
};

/** The tab an address names, or the one what it names lives in: a scenario in the explorer, a page among the pages. */
function tabOfAddress(address: ReportAddress, facet: Facet): string {
  if (address.tab) return address.tab;
  if (address.scenario || address.event || address.explore) return facet === 'front' ? 'scenarios' : 'explorer';
  return address.page ? 'pages' : 'summary';
}

/**
 * The tabs of the report, a back's or a front's: the tab shown and its panel alone. An address shows its tab as a click
 * does, for the page still listens to the clicks on its tabs.
 */
export function TabsScreen({ view: model }: { readonly view: ReportModel }) {
  const { translateKey, navigation } = usePageContext();
  const facet: Facet = isFrontCorpus(model.pages ?? []) ? 'front' : 'back';
  const [active, setActive] = useState(() => TABS.find((tab) => tab.facet === facet)!.panel);
  // The navigation reads the tab shown as soon as an address applied it, before the tabs are drawn again.
  const shown = useRef(active);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const record = useAddress(
    () => {
      // A front's explorer opening a scenario shows the back's tab: the address names only the facet's own tabs.
      const tab = TABS.find((one) => one.panel === shown.current && one.facet === facet);
      return tab === undefined ? {} : { tab: tab.name };
    },
    (address) => {
      const name = tabOfAddress(address, facet);
      const tab = TABS.find((one) => one.facet === facet && one.name === name);
      if (tab === undefined) navigation.miss?.(name);
      else buttons.current[tab.panel]?.click();
    },
  );
  useLayoutEffect(() => {
    document.querySelectorAll('.panel').forEach((panel) => panel.classList.toggle('active', panel.id === active));
  }, [active]);
  const show = (panel: string) => {
    shown.current = panel;
    setActive(panel);
    document.querySelectorAll('.panel').forEach((one) => one.classList.toggle('active', one.id === panel));
    record(true);
  };
  const latestShow = useRef(show);
  latestShow.current = show;
  // Before the page's own listeners on a tab, which lay out the panel they expect to see: caught on the way down.
  useLayoutEffect(() => {
    const bar = Object.values(buttons.current).find((button) => button !== null)?.parentElement;
    const caught = (event: Event) => {
      const tab = (event.target as Element).closest<HTMLElement>('.tab');
      if (tab?.dataset.panel) latestShow.current(tab.dataset.panel);
    };
    bar?.addEventListener('click', caught, true);
    return () => bar?.removeEventListener('click', caught, true);
  }, []);
  return (
    <>
      {TABS.map((tab) => (
        <button
          class={`tab${tab.panel === active ? ' active' : ''}`}
          data-panel={tab.panel}
          hidden={tab.facet !== facet}
          ref={(button) => {
            buttons.current[tab.panel] = button;
          }}
        >
          {tab.icon}
          <span data-i18n={LABELS[tab.name]}>{translateKey(LABELS[tab.name] as never)}</span>
        </button>
      ))}
    </>
  );
}
