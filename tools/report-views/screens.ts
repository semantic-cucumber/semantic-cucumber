import { CATALOGS, createTranslator } from '../../packages/cucumber/src/i18n';
import { FAILURE_OWED_FAMILIES } from '../../packages/cucumber/src/model/dependencies/dependency-outage';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { isFrontCorpus, pageLabel } from '../../packages/cucumber/src/model/judgements/project/front-facet';
import { glanceOf } from '../../packages/cucumber/src/model/judgements/project/project-glance';
import { useCaseHolesOf } from '../../packages/cucumber/src/model/judgements/project/migration/use-case-holes';
import { holesScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/holes/use-case-holes';
import { apisInputOf, apisScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/apis/api-view';
import { eventSheetScreenOf, eventsInputOf, eventsScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/events/event-view';
import { failuresScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/failures/failures-view';
import { incompleteInputOf, incompleteListOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-list';
import { scenarioStatusOf } from '../../packages/cucumber/src/model/judgements/project/run/scenario-status';
import { boxContextOf, runOfScenario, statusOfScenario, type BoxModel } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/box-reading';
import { boxSceneScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/box-scene-screen';
import { declaredSystemsOf } from '../../packages/cucumber/src/model/judgements/project/coverage/declared-systems';
import { boxStageOf, familyOfSystemName, type BoxScenario } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';
import { scriptScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/script/script-view';
import { sequenceScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/sequence/sequence-screen-view';
import { declaredUseCasesOf, scenarioTreeScreenOf, withTreeGroups } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/tree/scenario-tree';
import { buildSystemDetail, buildSystemEntries, systemSheetScreenOf, systemSourceOf, systemsInputOf, systemsScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/systems/system-view';
import { useCasesInputOf, useCasesScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/use-cases/list/use-case-view';
import { useCaseSheetShownOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet-view';
import { homeViewOf } from '../../packages/cucumber/src/report/pages/run-report/back/home/home-view';
import { rightsScreenOf } from '../../packages/cucumber/src/report/pages/run-report/back/rights/rights-view';
import { upgradedModelOf } from '../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { frontHomePageViewOf } from '../../packages/cucumber/src/report/pages/run-report/front/home/front-home-input';
import { frontElementsOf } from '../../packages/cucumber/src/report/pages/run-report/front/elements/front-elements-input';
import { frontPagesGridOf, pagesReadingOf } from '../../packages/cucumber/src/report/pages/run-report/front/pages/front-pages-input';
import { frontUseCaseSheetOf } from '../../packages/cucumber/src/report/pages/run-report/front/use-cases/front-use-case-sheet';
import { frontTreeOf } from '../../packages/cucumber/src/report/pages/run-report/front/scenarios/front-tree';
import { severalActsNoticeOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/several-acts-notice';
import { CLOSED_TREE } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/tree/tree-state';
import { changeSaidOf, samplesViewOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/payload/payload-view';
import { translatorOf } from '../../packages/cucumber/src/report/shell/start/page-context';
import { caseSaidOf, effectLabelSaidOf, familySaidOf, statusSaidOf, systemTypeSaidOf } from '../../packages/cucumber/src/report/ui/text/case-labels';
import { readableLabel } from '../../packages/cucumber/src/report/ui/text/labels';
import { runKeyOf } from '../../packages/cucumber/src/vocabulary/scenario-identity';

const translate = createTranslator(CATALOGS.en, 'en');
export const say = translatorOf(translate as never, 'en');

const NOTHING_CHOSEN = { actors: [], byEvent: false, api: '', domain: '', sendsMail: false, emitsEvent: false, text: '' };
const INCOMPLETE_KINDS = ['', 'unassertedEffect', 'uncalledMock', 'missedOutage', 'unmockedQuery', 'earlyEmptiness', 'undefinedStep', 'classicGiven', 'classicThen', 'noUseCase', 'severalActs'];

/** A screen that throws is itself a fact of the report: said in the capture, it shows the day it starts or stops. */
function drawn(prepare: () => unknown): unknown {
  try {
    return prepare() ?? null;
  } catch (error) {
    return { thrown: error instanceof Error ? error.message : String(error) };
  }
}

function treeScreens(model: ReportModel): Record<string, unknown> {
  const scenarios = withTreeGroups(model.scenarios.map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })), model);
  const labels = { readableLabel, statusOf: (scenario: { key: string }) => scenarioStatusOf(scenario.key, model.execution), statusSaid: statusSaidOf, say };
  const openOn = (open: readonly string[]) =>
    scenarioTreeScreenOf(scenarios, declaredUseCasesOf(model.actions ?? []), { text: '', actor: '', status: '', open: [...open], current: null }, labels as never);
  const domains = openOn([]).domains.map((domain) => domain.node);
  const useCases = openOn(domains).domains.flatMap((domain) => (domain.useCases ?? []).map((node) => node.node));
  return { closed: openOn([]), unfolded: openOn([...domains, ...useCases]) };
}

function scenarioScreens(model: ReportModel): Record<string, unknown> {
  const host = { ...model, project: model.project ?? undefined } as BoxModel;
  const sceneLabels = {
    readableLabel,
    pageLabel: (route: string) => pageLabel(route, model.pages ?? []),
    statusSaid: statusSaidOf,
    typeSaid: systemTypeSaidOf,
    effectLabelSaid: effectLabelSaidOf,
    say,
  };
  return Object.fromEntries(
    model.scenarios.map((scenario) => {
      const run = runOfScenario(scenario as never, host);
      const notice = severalActsNoticeOf(scenario as { readonly playedActs?: readonly string[] }, { sequence: true, replay: Boolean((run as { replay?: unknown } | undefined)?.replay) });
      return [
        runKeyOf(scenario),
        {
          box: drawn(() => {
            if (notice !== null) return { severalActs: notice };
            const stage = boxStageOf(scenario as unknown as BoxScenario, run, boxContextOf(host, host, true));
            return { stage, scene: boxSceneScreenOf(stage, run, statusOfScenario(scenario as never, host), true, model.actorKinds ?? {}, sceneLabels as never) };
          }),
          script: drawn(() => scriptScreenOf(scenario as never, model.execution?.byScenario[runKeyOf(scenario)], { apis: model.apis ?? [], actorKinds: model.actorKinds ?? {} }, false, statusSaidOf)),
          sequence: drawn(() => sequenceScreenOf(model.execution?.byScenario[runKeyOf(scenario)], null, false)),
        },
      ];
    }),
  );
}

function incompleteScreens(model: ReportModel): Record<string, unknown> {
  const input = incompleteInputOf(model);
  return Object.fromEntries(INCOMPLETE_KINDS.map((kind) => [kind === '' ? 'all' : kind, drawn(() => incompleteListOf(input, { family: '', kind, order: 'problemsDesc' } as never))]));
}

function useCaseScreens(model: ReportModel): Record<string, unknown> {
  const input = useCasesInputOf(model);
  const labels = { familySaid: familySaidOf, effectLabelSaid: effectLabelSaidOf, readableLabel };
  return {
    list: drawn(() => useCasesScreenOf(input.useCases, input.scenarios, NOTHING_CHOSEN as never, input.incompleteness, input.actorKinds, labels as never)),
    sheets: Object.fromEntries(
      (model.actions ?? []).map((useCase) => [
        `${useCase.name}${useCase.domain === undefined ? '' : ` · ${useCase.domain}`}`,
        drawn(() => (isFrontCorpus(model.pages ?? []) ? frontUseCaseSheetOf(useCase, model as never) : useCaseSheetShownOf(model as never, useCase.name))),
      ]),
    ),
  };
}

function eventScreens(model: ReportModel): Record<string, unknown> {
  const input = eventsInputOf(model);
  return {
    list: drawn(() => eventsScreenOf(input.events, input.useCases, '')),
    sheets: Object.fromEntries((model.events ?? []).map((event) => [event.id, drawn(() => eventSheetScreenOf(event, model.actions, model.scenariosWithOneAct as never, caseSaidOf))])),
  };
}

function systemScreens(model: ReportModel): Record<string, unknown> {
  const input = systemsInputOf(model);
  const source = systemSourceOf(model.scenariosWithOneAct as never, model.execution, model.systems, declaredSystemsOf(model));
  const context = { apiSystems: (model.apis ?? []).map((api) => api.system), declaresEvents: (model.events ?? []).length > 0, scenarios: source.scenarios };
  return {
    list: drawn(() => systemsScreenOf(input.entries, { text: '', family: '' }, FAILURE_OWED_FAMILIES, familySaidOf)),
    sheets: Object.fromEntries(
      buildSystemEntries(source).map((entry) => [entry.name, drawn(() => systemSheetScreenOf(entry, buildSystemDetail(entry, source), context as never, FAILURE_OWED_FAMILIES, familySaidOf))]),
    ),
  };
}

function apiScreens(model: ReportModel): Record<string, unknown> {
  const input = apisInputOf(model);
  return { query: drawn(() => apisScreenOf(input, 'query', null, samplesViewOf)), command: drawn(() => apisScreenOf(input, 'command', null, samplesViewOf)) };
}

function frontScreens(model: ReportModel): Record<string, unknown> {
  if (!isFrontCorpus(model.pages ?? [])) return {};
  return {
    'front-home': drawn(() => frontHomePageViewOf(model as never)),
    'front-elements': Object.fromEntries(
      ['read', 'touch', 'undeclared'].map((family) => [family, drawn(() => frontElementsOf(model as never, { family, text: '', expanded: new Set() } as never, translate as never, false))]),
    ),
    'front-pages': drawn(() => frontPagesGridOf(pagesReadingOf(model as never))),
    'front-tree': drawn(() => frontTreeScreens(model)),
  };
}

function frontTreeScreens(model: ReportModel): Record<string, unknown> {
  const tree = frontTreeOf(model);
  const openOn = (open: readonly string[]) => tree.screenOf({ ...CLOSED_TREE, open: [...open] }, say);
  return { closed: openOn([]), unfolded: openOn(everyNodeOf(openOn)) };
}

// A node shows its children only once open: opening what each pass reveals reaches the deepest group.
function everyNodeOf(openOn: (open: readonly string[]) => unknown): string[] {
  let open: string[] = [];
  for (;;) {
    const found = [...new Set(nodesIn(openOn(open)))].sort();
    if (found.length === open.length) return open;
    open = found;
  }
}

function nodesIn(screen: unknown): string[] {
  if (Array.isArray(screen)) return screen.flatMap(nodesIn);
  if (screen === null || typeof screen !== 'object') return [];
  return Object.entries(screen).flatMap(([key, value]) => (key === 'node' && typeof value === 'string' ? [value] : nodesIn(value)));
}

/** What each screen of the report receives from this model, each prepared as its page prepares it. */
export function reportScreensOf(frozen: ReportModel, runAt: Date): Record<string, unknown> {
  const model = upgradedModelOf(frozen);
  return {
    model,
    glance: drawn(() => glanceOf(model as never, runAt)),
    home: drawn(() => homeViewOf(model)),
    rights: drawn(() => rightsScreenOf(model as never)),
    tree: drawn(() => treeScreens(model)),
    scenarios: scenarioScreens(model),
    incomplete: incompleteScreens(model),
    'use-cases': useCaseScreens(model),
    events: eventScreens(model),
    systems: systemScreens(model),
    apis: apiScreens(model),
    failures: drawn(() => failuresScreenOf(model)),
    holes: drawn(() => holesScreenOf(useCaseHolesOf(model.scenariosWithOneAct, model.execution), { changeSaid: changeSaidOf, familyOf: (name: string) => familyOfSystemName(name, declaredSystemsOf(model)) } as never)),
    ...frontScreens(model),
  };
}

/** A screen as its page receives it; one that could not be drawn fails the reading that asks for it. */
export function drawnScreenOf<Screen>(model: ReportModel, name: string): Screen | undefined {
  const screen = reportScreensOf(model, new Date(0))[name];
  if (screen !== null && typeof screen === 'object' && 'thrown' in screen) throw new Error(`The screen ${name} could not be drawn: ${String(screen.thrown)}`);
  return screen as Screen | undefined;
}
