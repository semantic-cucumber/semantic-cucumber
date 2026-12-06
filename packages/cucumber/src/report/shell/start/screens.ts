import { ApplicationHomeScreen } from '../../pages/application/home/ApplicationHomeScreen';
import { CiGuideScreen } from '../../pages/ci-guide/CiGuideScreen';
import { BoxFrame } from '../../pages/run-report/back/explorer/screens/scenario/box/BoxFrame';
import { BoxScreen } from '../../pages/run-report/back/explorer/screens/scenario/box/BoxScreen';
import { ScenarioHeadScreen, ScenarioStacksScreen, ScenarioWaysScreen } from '../../pages/run-report/back/explorer/screens/scenario/box/ScenarioBars';
import { FrameBanners } from '../../pages/run-report/frame/FrameBanners';
import { ElementSheet } from '../../pages/run-report/front/elements/ElementSheet';
import { PageSheet } from '../../pages/run-report/front/pages/PageSheet';
import { HoleScenariosDialog, HolesList } from '../../pages/run-report/back/explorer/holes/HolesScreens';
import { ScenarioTouches } from '../../pages/run-report/back/explorer/screens/scenario/view-switch/ScenarioTouches';
import { HolesBack, HolesHead } from '../../pages/run-report/back/explorer/holes/HolesHeading';
import { IncompleteBoxDialog, IncompleteExampleDialog } from '../../pages/run-report/back/explorer/screens/incomplete/IncompleteDialogs';
import { ReportSettings } from '../../pages/run-report/frame/ReportSettings';
import { ReportTitle } from '../../pages/run-report/frame/ReportTitle';
import { ApiComparisonDialog } from '../../pages/run-report/back/explorer/screens/apis/ApiComparisonDialog';
import { ApisScreen } from '../../pages/run-report/back/explorer/screens/apis/ApisScreen';
import { EventSheetScreen } from '../../pages/run-report/back/explorer/screens/events/EventSheetScreen';
import { EventsScreen } from '../../pages/run-report/back/explorer/screens/events/EventsScreen';
import { TabsScreen } from '../../pages/run-report/frame/TabsScreen';
import { ExploreSwitchScreen } from '../../pages/run-report/back/explorer/ExploreSwitchScreen';
import { ScenarioPickersScreen } from '../../pages/run-report/back/explorer/screens/scenario/pickers/ScenarioPickersScreen';
import { ViewSwitchScreen } from '../../pages/run-report/back/explorer/screens/scenario/view-switch/ViewSwitchScreen';
import { ScenarioTreeFiltersScreen, ScenarioTreeScreen } from '../../pages/run-report/back/explorer/screens/scenario/tree/ScenarioTreeScreen';
import { FrontElementsScreen } from '../../pages/run-report/front/elements/FrontElementsScreen';
import { FrontHomeScreen } from '../../pages/run-report/front/home/FrontHomeScreen';
import { FrontPagesScreen } from '../../pages/run-report/front/pages/FrontPagesScreen';
import { FrontScenariosScreen } from '../../pages/run-report/front/scenarios/FrontScenariosScreen';
import { FrontUseCasesScreen } from '../../pages/run-report/front/use-cases/FrontUseCasesScreen';
import { HistoryScreen } from '../../pages/shared/history/HistoryScreen';
import { HomeScreen } from '../../pages/run-report/back/home/HomeScreen';
import { IncompleteScreen } from '../../pages/run-report/back/explorer/screens/incomplete/IncompleteScreen';
import { FailuresScreen } from '../../pages/run-report/back/explorer/screens/failures/FailuresScreen';
import { ProjectHomeScreen } from '../../pages/project/ProjectHomeScreen';
import { RailScreen } from '../../pages/shared/rail/RailScreen';
import { CaptureLightbox } from '../../pages/run-report/back/explorer/screens/scenario/payload/CaptureLightbox';
import { PayloadDialog } from '../../pages/run-report/back/explorer/screens/scenario/payload/PayloadDialog';
import { RightsScreen } from '../../pages/run-report/back/rights/RightsScreen';
import { ScriptScreen } from '../../pages/run-report/back/explorer/screens/scenario/script/ScriptScreen';
import { WarningsDialog } from '../../pages/run-report/back/explorer/screens/scenario/script/WarningsDialog';
import { ServerHomeScreen } from '../../pages/server-home/ServerHomeScreen';
import { SystemSheetScreen } from '../../pages/run-report/back/explorer/screens/systems/SystemSheetScreen';
import { SystemsScreen } from '../../pages/run-report/back/explorer/screens/systems/SystemsScreen';
import { UseCaseSheetScreen } from '../../pages/run-report/back/explorer/screens/use-cases/sheet/UseCaseSheetScreen';
import { GuidanceSheetScreen } from '../../pages/run-report/shared/guidance/GuidanceSheetScreen';
import { UseCasesScreen } from '../../pages/run-report/back/explorer/screens/use-cases/list/UseCasesScreen';
import type { Screen } from './screen-root';

/** The screens a script of the components takes over, by the name their container carries (`data-screen`). */
export type ScreenRegistry = Readonly<Record<string, Screen<never>>>;

/**
 * Two scripts, one for the report of a run, one for the server's pages: each carries its own
 * screens only, a screen shown on both registered in both.
 */
export const REPORT_SCREENS: ScreenRegistry = {
  box: BoxScreen as Screen<never>,
  boxFrame: BoxFrame as Screen<never>,
  holes: HolesList as Screen<never>,
  holeScenarios: HoleScenariosDialog as Screen<never>,
  holesBack: HolesBack as Screen<never>,
  holesHead: HolesHead as Screen<never>,
  scenarioTouches: ScenarioTouches as Screen<never>,
  incompleteExample: IncompleteExampleDialog as Screen<never>,
  incompleteBox: IncompleteBoxDialog as Screen<never>,
  pageSheet: PageSheet as Screen<never>,
  elementSheet: ElementSheet as Screen<never>,
  scenarioHead: ScenarioHeadScreen as Screen<never>,
  scenarioWays: ScenarioWaysScreen as Screen<never>,
  scenarioStacks: ScenarioStacksScreen as Screen<never>,
  scenarioTree: ScenarioTreeScreen as Screen<never>,
  scenarioTreeFilters: ScenarioTreeFiltersScreen as Screen<never>,
  scenarioPickers: ScenarioPickersScreen as Screen<never>,
  viewSwitch: ViewSwitchScreen as Screen<never>,
  tabs: TabsScreen as Screen<never>,
  exploreSwitch: ExploreSwitchScreen as Screen<never>,
  home: HomeScreen as Screen<never>,
  frame: FrameBanners as Screen<never>,
  title: ReportTitle as Screen<never>,
  settings: ReportSettings as Screen<never>,
  rights: RightsScreen as Screen<never>,
  incomplete: IncompleteScreen as Screen<never>,
  failures: FailuresScreen as Screen<never>,
  events: EventsScreen as Screen<never>,
  eventSheet: EventSheetScreen as Screen<never>,
  systems: SystemsScreen as Screen<never>,
  systemSheet: SystemSheetScreen as Screen<never>,
  apis: ApisScreen as Screen<never>,
  apiComparison: ApiComparisonDialog as Screen<never>,
  useCases: UseCasesScreen as Screen<never>,
  useCaseSheet: UseCaseSheetScreen as Screen<never>,
  guidanceSheet: GuidanceSheetScreen as Screen<never>,
  payload: PayloadDialog as Screen<never>,
  lightbox: CaptureLightbox as Screen<never>,
  script: ScriptScreen as Screen<never>,
  warnings: WarningsDialog as Screen<never>,
  frontHome: FrontHomeScreen as Screen<never>,
  frontScenarios: FrontScenariosScreen as Screen<never>,
  frontElements: FrontElementsScreen as Screen<never>,
  frontPages: FrontPagesScreen as Screen<never>,
  frontUseCases: FrontUseCasesScreen as Screen<never>,
};

export const SERVER_PAGE_SCREENS: ScreenRegistry = {
  projectHome: ProjectHomeScreen as Screen<never>,
  rail: RailScreen as Screen<never>,
  serverHome: ServerHomeScreen as Screen<never>,
  history: HistoryScreen as Screen<never>,
  desk: ApplicationHomeScreen as Screen<never>,
  ciGuide: CiGuideScreen as Screen<never>,
};
