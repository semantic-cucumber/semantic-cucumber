import type { Translate } from '../../../../shell/start/page-context';
import { ScreenContainer, type ScreensWritten } from '../../../../ui/components/screen-container';

/** The explorer's tabs, each a view of the report, drawn again by their screen in the reader's language. */
function ExploreSwitch({ translate }: { readonly translate: Translate }) {
  const view = (name: string) => <span data-i18n={`explore.view.${name}`}>{translate(`explore.view.${name}`)}</span>;
  return (
    <div class="switchbar explore-tabs">
      <div class="actor-seg" id="exploreSwitch" data-screen="exploreSwitch" data-screen-model>
        <button data-view="actions" class="on">
          <svg viewBox="0 0 16 16">
            <path d="M2 4h12M2 8h12M2 12h8" />
          </svg>
          {view('actions')}
        </button>
        <button data-view="scenario">
          <svg viewBox="0 0 16 16">
            <rect x="2" y="3" width="5" height="4" rx="1" />
            <rect x="9" y="9" width="5" height="4" rx="1" />
            <path d="M4.5 7v2.5a1.5 1.5 0 0 0 1.5 1.5h3" />
          </svg>
          {view('scenario')}
        </button>
        <button data-view="systems">
          <svg viewBox="0 0 16 16">
            <rect x="2.5" y="2.5" width="11" height="4.2" rx="1" />
            <rect x="2.5" y="9.3" width="11" height="4.2" rx="1" />
            <circle cx="5" cy="4.6" r=".6" />
            <circle cx="5" cy="11.4" r=".6" />
          </svg>
          {view('systems')}
        </button>
        <button data-view="apis">
          <svg viewBox="0 0 16 16">
            <path d="M6 2v3M10 2v3M5 5h6v3a3 3 0 0 1-6 0z" />
            <path d="M8 11v3" />
          </svg>
          {view('apis')}
        </button>
        <button data-view="events">
          <svg viewBox="0 0 16 16">
            <rect x="2.5" y="4" width="11" height="8" rx="1" />
            <path d="M3 5l5 3.5L13 5" />
          </svg>
          {view('events')}
        </button>
        <button data-view="failures">
          <svg viewBox="0 0 16 16">
            <circle cx="8" cy="8" r="5.5" />
            <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" />
          </svg>
          {view('failures')}
        </button>
        <button data-view="incomplete">
          <svg viewBox="0 0 16 16">
            <circle cx="8" cy="8" r="5.5" />
            <path d="M8 2.5A5.5 5.5 0 0 1 13.5 8H8z" />
          </svg>
          {view('incomplete')}
        </button>
      </div>
    </div>
  );
}

/** The scenario's tree and its pickers, as Node writes them before their screens draw them. */
function ScenarioPickers({ translate }: { readonly translate: Translate }) {
  return (
    <div class="uc-pick" style="align-items:flex-start" hidden data-screen="scenarioPickers" data-screen-model>
      <div style="display:flex;flex-direction:column;gap:.9rem">
        <div class="uc-field">
          <span class="uc-field-h" id="ucActionHeading" data-i18n="explore.scenario.action">
            {translate('explore.scenario.action')}
          </span>
          <div class="uc-picker" id="ucActionPicker">
            <button type="button" class="uc-picker-btn" id="ucActionBtn">
              <span id="ucActionLabel"></span>
              <span class="uc-caret">▾</span>
            </button>
            <div class="uc-menu" id="ucActionMenu" hidden></div>
          </div>
        </div>
        <div class="uc-field" id="scnKindField" hidden>
          <span class="uc-field-h" data-i18n="explore.scenario.kind">
            {translate('explore.scenario.kind')}
          </span>
          <div class="actor-seg" id="scnKindSeg" style="margin:.15rem 0 0"></div>
        </div>
      </div>
      <div class="uc-field">
        <span class="uc-field-h" data-i18n="explore.scenario.scenario">
          {translate('explore.scenario.scenario')}
        </span>
        <div class="uc-picker" id="ucScenarioPicker">
          <button type="button" class="uc-picker-btn uc-picker-btn-scn" id="ucScenarioBtn">
            <span id="ucScenarioLabel"></span>
            <span class="uc-caret">▾</span>
          </button>
          <div class="uc-menu" id="ucScenarioMenu" hidden></div>
        </div>
      </div>
    </div>
  );
}

/** One scenario's detail: its tree, head, view switch, Box and script, each the container of its screen. */
function ExploreScenario({ translate, locale, screens }: { readonly translate: Translate; readonly locale: string; readonly screens: ScreensWritten }) {
  return (
    <div id="exploreScenario" class="scn-layout" hidden>
      <div class="scn-filters-row" id="scnTreeFiltersRow" data-screen="scenarioTreeFilters" data-screen-model></div>
      <aside class="scn-tree-panel" id="scnTreePanel" data-screen="scenarioTree" data-screen-model>
        <nav id="scnTree" class="scn-tree" data-i18n-aria-label="tree.label" aria-label={translate('tree.label')}></nav>
      </aside>
      <div class="scn-main">
        <ScenarioPickers translate={translate} />
        <header class="scn-head" id="ucHead" hidden data-screen="scenarioHead" data-screen-model data-screen-locale={locale}></header>
        <div class="uc-viewswitch">
          <h2 class="scn-section-h" data-i18n="explore.scenario.touches" data-screen="scenarioTouches" data-screen-model>
            {translate('explore.scenario.touches')}
          </h2>
          <div class="actor-seg" id="ucViewSwitch" data-screen="viewSwitch" data-screen-model>
            <button type="button" data-view="box" class="on" data-i18n="view.box">
              {translate('view.box')}
            </button>
            <button type="button" data-view="sequence" data-i18n="view.sequence">
              {translate('view.sequence')}
            </button>
            <button type="button" data-view="replay" hidden data-i18n="view.replay">
              {translate('view.replay')}
            </button>
          </div>
        </div>
        <div id="ucStacks" class="fs-ways uc-ways" hidden data-screen="scenarioStacks" data-screen-model data-screen-locale={locale}></div>
        <div id="ucWays" class="fs-ways uc-ways" hidden data-screen="scenarioWays" data-screen-model data-screen-locale={locale}></div>
        <div class="box-fit" id="boxFit" hidden data-screen="boxFrame" data-screen-model data-screen-locale={locale}></div>
        <div id="usecaseBox" data-screen="box" data-screen-model data-screen-locale={locale}></div>
        <ScreenContainer tag="section" class="uc-script" id="ucScript" screen="script" locale={locale} written={screens.script} hidden />
        <ScreenContainer tag="dialog" class="sheet uc-dlg" id="ucWarnDlg" screen="warnings" locale={locale} written={screens.warnings} />
      </div>
    </div>
  );
}

/** The explorer: its tabs and the containers of its views, each drawn by its screen. */
export function ExplorerPanel({ translate, locale, screens }: { readonly translate: Translate; readonly locale: string; readonly screens: ScreensWritten }) {
  return (
    <section class="panel" id="p-search">
      <ExploreSwitch translate={translate} />
      <ScreenContainer tag="div" id="exploreActions" screen="useCases" locale={locale} written={screens.useCases} />
      <ScreenContainer tag="div" id="exploreSystems" screen="systems" locale={locale} written={screens.systems} hidden />
      <ExploreScenario translate={translate} locale={locale} screens={screens} />
      <ScreenContainer tag="div" id="exploreApis" screen="apis" locale={locale} written={screens.apis} hidden />
      <ScreenContainer tag="div" id="exploreEvents" screen="events" locale={locale} written={screens.events} hidden />
      <ScreenContainer tag="div" id="exploreFailures" screen="failures" locale={locale} written={screens.failures} hidden />
      <ScreenContainer tag="div" id="exploreIncomplete" screen="incomplete" locale={locale} written={screens.incomplete} hidden />
    </section>
  );
}
