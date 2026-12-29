import { CATALOGS } from '../../../../i18n/catalogs';
import { partialRunShownOf } from '../frame/partial-run-banner';
import { interruptedRunShownOf } from '../frame/interrupted-run-banner';
import { DEFAULT_LOCALE, type Locale } from '../../../../i18n/locale';
import { createTranslator } from '../../../../i18n/translate';
import { ELEMENT_BOX_SOURCE, rrwebBundle } from '@semantic-cucumber/replay/internal';
import { ELEMENT_BOX_GLOBAL } from '../back/explorer/screens/scenario/replay/shown-place';
import { ApiComparisonDialog } from '../back/explorer/screens/apis/ApiComparisonDialog';
import { ApisScreen } from '../back/explorer/screens/apis/ApisScreen';
import { EventSheetScreen } from '../back/explorer/screens/events/EventSheetScreen';
import { EventsScreen } from '../back/explorer/screens/events/EventsScreen';
import { FRAME_STYLE, REPORT_FRAME_STYLE } from '../../shared/frame/frame-bar';
import { unobservedIn, unobservedNoticesOf } from '../../../../model/judgements/project/run/unobserved/unobserved-notices';
import { frameScreenOf } from '../frame/frame-view';
import { settingsViewOf } from '../frame/settings-view';
import { titleViewOf } from '../frame/title-view';
import { FrontElementsScreen } from '../front/elements/FrontElementsScreen';
import { FrontHomeScreen } from '../front/home/FrontHomeScreen';
import { FrontPagesScreen } from '../front/pages/FrontPagesScreen';
import { FrontUseCasesScreen } from '../front/use-cases/FrontUseCasesScreen';
import { FrontScenariosScreen } from '../front/scenarios/FrontScenariosScreen';
import { frontHomePageViewOf } from '../front/home/front-home-input';
import { HomeScreen } from '../back/home/HomeScreen';
import { homeViewOf } from '../back/home/home-view';
import { IncompleteScreen } from '../back/explorer/screens/incomplete/IncompleteScreen';
import { FailuresScreen } from '../back/explorer/screens/failures/FailuresScreen';
import { LOCALE_FLAGS } from '../../../ui/text/locale-flags';
import { logoMarkSvg } from '../../../ui/components/logo';
import type { ReportModel } from '../../../../model/judgements/project/model';
import { CaptureLightbox } from '../back/explorer/screens/scenario/payload/CaptureLightbox';
import { PayloadDialog } from '../back/explorer/screens/scenario/payload/PayloadDialog';
import { presenceScript } from '../../../shell/served/presence-script';
import { projectMenu } from '../frame/project-menu';
import { RAIL_HEAD_HEIGHT, RAIL_STYLE, RAIL_WIDTH } from '../../shared/rail/rail-style';
import { REPORT_STYLE } from './report-style';
import { clientScript } from '../../../shell/served/client-script';
import { renderScreenOrNothing } from '../../../shell/start/render-screen';
import { pageContextOf, type Translate } from '../../../shell/start/page-context';
import { serverPagesScriptAddress } from '../../../shell/served/served-apart';
import { RightsScreen } from '../back/rights/RightsScreen';
import { rightsScreenOf } from '../back/rights/rights-view';
import { ScriptScreen } from '../back/explorer/screens/scenario/script/ScriptScreen';
import { WarningsDialog } from '../back/explorer/screens/scenario/script/WarningsDialog';
import { SystemSheetScreen } from '../back/explorer/screens/systems/SystemSheetScreen';
import { SystemsScreen } from '../back/explorer/screens/systems/SystemsScreen';
import { UseCaseSheetScreen } from '../back/explorer/screens/use-cases/sheet/UseCaseSheetScreen';
import { GuidanceSheetScreen } from '../shared/guidance/GuidanceSheetScreen';
import { UseCasesScreen } from '../back/explorer/screens/use-cases/list/UseCasesScreen';
import type { RenderOptions } from './render-report';
import { upgradedModelOf } from './upgraded-model';
import { CATALOGS_ID, PAGE_FACTS_ID, pageFactsOf } from './page-facts';
import { embedJsonInScript } from '../../../../support/script-json';
import type { ReportDocumentInput } from './ReportDocument';

// The texts of the editor and of the commands weigh a fifth of the catalogs, and no page shows one.
const SAID_ELSEWHERE = ['cli.', 'configuration.', 'editor.', 'existing.', 'generate.', 'wizard.'];
const REPORT_CATALOGS = Object.fromEntries(
  Object.entries(CATALOGS).map(([locale, catalog]) => [locale, Object.fromEntries(Object.entries(catalog).filter(([key]) => !SAID_ELSEWHERE.some((family) => key.startsWith(family))))]),
);

const SCREENS_FROM_MODEL = {
  incomplete: IncompleteScreen,
  failures: FailuresScreen,
  events: EventsScreen,
  eventSheet: EventSheetScreen,
  systems: SystemsScreen,
  systemSheet: SystemSheetScreen,
  apis: ApisScreen,
  apiComparison: ApiComparisonDialog,
  useCases: UseCasesScreen,
  useCaseSheet: UseCaseSheetScreen,
  guidanceSheet: GuidanceSheetScreen,
  payload: PayloadDialog,
  lightbox: CaptureLightbox,
  script: ScriptScreen,
  warnings: WarningsDialog,
  frontScenarios: FrontScenariosScreen,
  frontElements: FrontElementsScreen,
  frontPages: FrontPagesScreen,
  frontUseCases: FrontUseCasesScreen,
} as const;

/** What a report's page is made of, worked out once by Node from the model and how it is rendered. */
export function reportPagePartsOf(model: ReportModel, options: RenderOptions = {}): ReportDocumentInput {
  const {
    crossLinks = [],
    services = [],
    projects = [],
    settings,
    presence = false,
    sequenceDiagnosis,
    sequenceDeclarationAddress,
    domainTagsAddress,
    partialRun,
    sourcesChanged,
    rail,
    title,
  } = options;
  const locale = (options.locale ?? DEFAULT_LOCALE) as Locale;
  const upgraded = upgradedModelOf(model);
  const translate = createTranslator(CATALOGS[locale], locale) as Translate;
  const homeView = homeViewOf(options.branch === undefined ? upgraded : { ...upgraded, branch: options.branch });
  const rightsView = rightsScreenOf(upgraded);
  const frontHomeView = frontHomePageViewOf(upgraded);
  const context = pageContextOf(locale, translate, {}, { tagsAddress: domainTagsAddress ?? null, served: false, site: false, file: false });
  const screens: Record<string, string> = {
    home: renderScreenOrNothing(HomeScreen, homeView, context),
    frontHome: renderScreenOrNothing(FrontHomeScreen, frontHomeView, context),
    rights: renderScreenOrNothing(RightsScreen, rightsView, context),
    ...Object.fromEntries(Object.entries(SCREENS_FROM_MODEL).map(([name, screen]) => [name, renderScreenOrNothing(screen as never, upgraded as never, context)])),
  };
  return {
    locale,
    translate,
    logoMark: logoMarkSvg('light', 'class="rpt-brand-mark" aria-hidden="true"'),
    frameTitle: title ?? '',
    rail: rail === undefined ? null : { markup: rail, style: `${RAIL_STYLE}${REPORT_WITH_RAIL_STYLE}${FRAME_STYLE}${REPORT_FRAME_STYLE}` },
    style: REPORT_STYLE,
    screens,
    data: {
      report: embedJsonInScript(upgraded),
      homeView: embedJsonInScript(homeView),
      frontHomeView: embedJsonInScript(frontHomeView),
      rightsView: embedJsonInScript(rightsView),
      frameView: embedJsonInScript(frameScreenOf(partialRunShownOf(partialRun, upgraded), sourcesChanged, interruptedRunShownOf(upgraded, partialRun), unobservedNoticesOf(unobservedIn(upgraded.execution)))),
      titleView: embedJsonInScript(titleViewOf(Boolean(upgraded.execution), upgraded.project, services, projectMenu(projects))),
      settingsView: embedJsonInScript(settingsViewOf(Object.keys(CATALOGS), LOCALE_FLAGS, settings)),
      [CATALOGS_ID]: embedJsonInScript(REPORT_CATALOGS),
      [PAGE_FACTS_ID]: embedJsonInScript(
        pageFactsOf({
          runLocale: locale,
          crossLinks,
          sequenceDiagnosis,
          ...(sequenceDeclarationAddress !== undefined ? { sequenceDeclarationAddress } : {}),
          ...(domainTagsAddress !== undefined ? { domainTagsAddress } : {}),
        }),
      ),
    },
    scripts: {
      // The rrweb rebuild (~85 KB) only when a scenario has frames to replay: a report without replay does not pay for it.
      // The capture's measure goes with it, a script and not a compiled string: a page served with a strict policy runs it.
      rrweb:
        model.execution?.replayAssets !== undefined
          ? `${rrwebBundle()}\n;globalThis.${ELEMENT_BOX_GLOBAL} = (${ELEMENT_BOX_SOURCE});`.replace(/<\/script/gi, '<\\/script')
          : '',
      client: `${clientScript()}${rail === undefined ? '' : `<script src="${serverPagesScriptAddress()}"></script>`}`,
      presence: presence ? presenceScript({ waiting: translate('presence.waiting'), reopen: translate('presence.reopen') }, true) : '',
    },
  };
}

/** The report beside the rail: the rail fixed on the left, what it now does left out of the report's own bar. */
export const REPORT_WITH_RAIL_STYLE = `
  body.with-rail { padding-left: ${RAIL_WIDTH}; }
  body.with-rail > .rail { position: fixed; top: 0; bottom: 0; left: 0; width: ${RAIL_WIDTH}; height: auto; z-index: 30; }
  body.with-rail #rptBrand, body.with-rail #rptTitle, body.with-rail #rptSettings { display: none; }
  body.with-rail .rpt-header { height: ${RAIL_HEAD_HEIGHT}; }
  @media (max-width: 760px) {
    body.with-rail { padding-left: 0; }
    body.with-rail > .rail { position: static; width: auto; }
    body.with-rail .rpt-header { height: auto; }
  }

  /* The bar belongs to the frame, as the rail does: the report's banners go under it, the rail shown or hidden. */
  @media (min-width: 761px) {
    body.with-rail { display: flex; flex-direction: column; }
    body.with-rail > .topbar { order: -1; }
  }

  /* The rail hidden, the report takes the width; its bar starts after the rail's head, which lies on it. */
  @media (min-width: 761px) {
    body.with-rail:has(> .rail[data-rail="hidden"]) { padding-left: 0; }
    body.with-rail:has(> .rail[data-rail="hidden"]) > .topbar { padding-left: ${RAIL_WIDTH}; }
    body.with-rail > .rail[data-rail="hidden"] { bottom: auto; height: ${RAIL_HEAD_HEIGHT}; z-index: 60; }
  }
`;
