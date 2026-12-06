import { render } from 'preact-render-to-string';
import type { Translate } from '../../../shell/start/page-context';
import { ExplorerPanel } from '../back/explorer/ExplorerPanel';
import { htmlDocumentOf } from '../../../ui/components/html-document';
import { RawMarkup, withRawMarkup } from '../../../ui/components/raw-markup';
import { ScreenContainer, type ScreensWritten } from '../../../ui/components/screen-container';

/** Everything a report's page holds, written by Node: the components' script takes it over in the reader's language. */
export interface ReportDocumentInput {
  readonly locale: string;
  readonly translate: Translate;
  /** Raw markup written as it is: the logo, the frame's title, the rail beside a served report. */
  readonly logoMark: string;
  readonly frameTitle: string;
  readonly rail: { readonly markup: string; readonly style: string } | null;
  readonly style: string;
  readonly screens: ScreensWritten;
  /** The data and the views the page reads, by the id of their script, already escaped for a script element. */
  readonly data: Readonly<Record<string, string>>;
  /** Scripts written as they are: the rrweb rebuild when the run replays, the components' script, the presence. */
  readonly scripts: { readonly rrweb: string; readonly client: string; readonly presence: string };
}

const TAB_ICONS = {
  summary: (
    <svg viewBox="0 0 16 16">
      <path d="M2 14h12" />
      <rect x="3" y="8.2" width="2.4" height="4.6" />
      <rect x="6.8" y="4.6" width="2.4" height="8.2" />
      <rect x="10.6" y="9.4" width="2.4" height="3.4" />
    </svg>
  ),
  explorer: (
    <svg viewBox="0 0 16 16">
      <path d="M2.5 11l7-3.5 1.2 2.4-7 3.5z" />
      <path d="M9.5 7.5l2.2-1.1 1.1 2.2-2.2 1.1z" />
      <path d="M4 12.2L3 15M6.2 11.3L7.2 15" />
    </svg>
  ),
  rights: (
    <svg viewBox="0 0 16 16">
      <rect x="3.5" y="7" width="9" height="6.4" rx="1.2" />
      <path d="M5.6 7V5.3a2.4 2.4 0 0 1 4.8 0V7" />
    </svg>
  ),
  pages: (
    <svg viewBox="0 0 16 16">
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </svg>
  ),
  elements: (
    <svg viewBox="0 0 16 16">
      <rect x="2" y="2.5" width="12" height="3" rx="1" />
      <rect x="2" y="7" width="7" height="3" rx="1" />
      <rect x="2" y="11.5" width="9" height="2.5" rx="1" />
    </svg>
  ),
  useCases: (
    <svg viewBox="0 0 16 16">
      <circle cx="5" cy="5" r="2.2" />
      <path d="M9 5h5M9 11h5" />
      <circle cx="5" cy="11" r="2.2" />
    </svg>
  ),
  scenarios: (
    <svg viewBox="0 0 16 16">
      <path d="M2 4h12M2 8h12M2 12h8" />
    </svg>
  ),
} as const;

const TABS: readonly { readonly panel: string; readonly label: keyof typeof TAB_ICONS; readonly hidden: boolean }[] = [
  { panel: 'p-home', label: 'summary', hidden: false },
  { panel: 'p-search', label: 'explorer', hidden: false },
  { panel: 'p-rights', label: 'rights', hidden: false },
  { panel: 'p-front-home', label: 'summary', hidden: true },
  { panel: 'p-front-uc', label: 'useCases', hidden: true },
  { panel: 'p-front-pages', label: 'pages', hidden: true },
  { panel: 'p-front-el', label: 'elements', hidden: true },
  { panel: 'p-front-scn', label: 'scenarios', hidden: true },
];

/** The report's bar: its frame's title, its mark, its title, its tabs and its settings, each part drawn by its screen. */
function TopBar({ input }: { readonly input: ReportDocumentInput }) {
  const { translate } = input;
  return (
    <header class="topbar">
      <div class="rpt-header">
        <RawMarkup name="frameTitle" />
        <a class="rpt-brand" id="rptBrand" aria-label="Semantic Cucumber">
          <RawMarkup name="logoMark" />
          <div class="rpt-brand-word">
            <b>Semantic Cucumber</b>
            <small>Make testing make sense.</small>
          </div>
        </a>
        <div class="rpt-title" id="rptTitle" data-screen="title"></div>
        <nav class="tabs" id="tabs" data-screen="tabs" data-screen-model>
          {TABS.map((tab, index) => (
            <button class={`tab${index === 0 ? ' active' : ''}`} data-panel={tab.panel} hidden={tab.hidden}>
              {TAB_ICONS[tab.label]}
              <span data-i18n={`tab.${tab.label}`}>{translate(`tab.${tab.label}`)}</span>
            </button>
          ))}
        </nav>
        <div class="rpt-settings" id="rptSettings" data-screen="settings"></div>
      </div>
    </header>
  );
}

/** The window of the effects no scenario checks, over the whole page, with its own head and its scenarios' window. */
function HolesOverlay({ input }: { readonly input: ReportDocumentInput }) {
  const { translate, locale } = input;
  return (
    <dialog class="holes-overlay" id="holesOverlay">
      <div class="holes-ov-inner">
        <div class="holes-ov-bar" data-screen="holesBack" data-screen-model>
          <button type="button" class="holes-ov-back" id="holesOverlayClose">
            {'← '}
            <span data-i18n="holes.backHome">{translate('holes.backHome')}</span>
          </button>
        </div>
        <div class="view-head" data-screen="holesHead" data-screen-model>
          <div>
            <p class="eyebrow" data-i18n="holes.eyebrow">
              {translate('holes.eyebrow')}
            </p>
            <h2 class="view-title" data-i18n="holes.title">
              {translate('holes.title')}
            </h2>
            <p class="view-lede" data-i18n-html="holes.sub" dangerouslySetInnerHTML={{ __html: translate('holes.sub') }} />
          </div>
        </div>
        <ScreenContainer tag="div" id="holesBody" screen="holes" locale={locale} />
      </div>
      <ScreenContainer tag="dialog" class="sheet uc-dlg uc-dlg-wide" id="ucHolesScnDlg" screen="holeScenarios" locale={locale} />
    </dialog>
  );
}

/** The windows a view opens over the page, outside every panel, so that no hidden ancestor keeps them closed. */
function Dialogs({ input }: { readonly input: ReportDocumentInput }) {
  const { locale, screens } = input;
  const dialog = (id: string, screen: string, className: string) => (
    <ScreenContainer tag="dialog" class={className} id={id} screen={screen} locale={locale} written={screens[screen]} />
  );
  return (
    <>
      <HolesOverlay input={input} />
      {dialog('detail', 'useCaseSheet', 'sheet')}
      {dialog('guidanceDlg', 'guidanceSheet', 'sheet uc-dlg guide-dlg')}
      {dialog('ucPayloadDlg', 'payload', 'sheet uc-dlg')}
      {dialog('feDlg', 'elementSheet', 'sheet uc-dlg fp-zoom-dlg fe-dlg')}
      {dialog('ucLightboxDlg', 'lightbox', 'uc-lightbox')}
      {dialog('pageSheet', 'pageSheet', 'sheet uc-dlg uc-dlg-wide')}
      {dialog('eventDlg', 'eventSheet', 'sheet uc-dlg uc-dlg-wide')}
      {dialog('incExampleDlg', 'incompleteExample', 'sheet uc-dlg inc-example-dlg')}
      {dialog('incBoxDlg', 'incompleteBox', 'sheet uc-dlg inc-box-dlg')}
      {dialog('systemDlg', 'systemSheet', 'sheet uc-dlg uc-dlg-wide')}
      {dialog('apiCmpDlg', 'apiComparison', 'sheet uc-dlg uc-dlg-wide')}
    </>
  );
}

/** The page's body: the frame's banners, the bar, the panels of the back and of the front, the rights, the windows. */
function ReportBody({ input }: { readonly input: ReportDocumentInput }) {
  const { locale, screens, translate } = input;
  return (
    <>
      <div id="frameBanners" data-screen="frame"></div>
      <TopBar input={input} />
      <main class="container">
        <ScreenContainer tag="section" class="panel active" id="p-home" screen="home" fromModel={false} locale={locale} written={screens.home} />
        <ExplorerPanel translate={translate} locale={locale} screens={screens} />
        <section class="panel" id="p-front-home">
          <ScreenContainer tag="div" id="fhBody" screen="frontHome" fromModel={false} locale={locale} written={screens.frontHome} />
        </section>
        <ScreenContainer tag="section" class="panel" id="p-front-uc" screen="frontUseCases" locale={locale} written={screens.frontUseCases} />
        <ScreenContainer tag="section" class="panel" id="p-front-pages" screen="frontPages" locale={locale} written={screens.frontPages} />
        <ScreenContainer tag="section" class="panel" id="p-front-el" screen="frontElements" locale={locale} written={screens.frontElements} />
        <ScreenContainer tag="section" class="panel" id="p-front-scn" screen="frontScenarios" locale={locale} written={screens.frontScenarios} />
        <ScreenContainer tag="section" class="panel" id="p-rights" screen="rights" fromModel={false} locale={locale} written={screens.rights} />
        <Dialogs input={input} />
      </main>
    </>
  );
}

/** A report's page, written whole by Node: its head, its body, then the data, the views and the scripts it reads. */
export function reportDocumentOf(input: ReportDocumentInput): string {
  const body = withRawMarkup(render(<ReportBody input={input} />), { frameTitle: input.frameTitle, logoMark: input.logoMark });
  const data = Object.entries(input.data)
    .map(([id, value]) => `<script id="${id}" type="application/json">${value}</script>`)
    .join('\n');
  return htmlDocumentOf(
    { locale: input.locale, title: input.translate('report.documentTitle'), style: input.rail === null ? input.style : `${input.style}${input.rail.style}` },
    [
      input.rail === null ? '<body>' : `<body class="with-rail">`,
      `${input.rail === null ? '' : input.rail.markup}${body}`,
      `<script>${input.scripts.rrweb}</script>`,
      data,
      input.scripts.client,
      input.scripts.presence,
      '</body>',
    ].join('\n'),
  );
}
