import type { ExpectedRoute, RouteCalls, RouteServedToServices } from '../../../model/judgements/application/http-links';
import { EXIT_CODE, type ExitCode } from '../exit-code';
import { readCheckedCommandLine, type OptionSpecification } from '../command-line/command-line';
import type { MessageKey, Translate } from '../../../i18n';
import { holeGroupHeading, holeLine } from '../../../report/pages/application/map/panel/hole-list-view';
import { holeGroupsOf, type MapHole } from '../../../model/judgements/application/map-holes';
import type { ServicesOnBranch } from '../../../model/judgements/application/service-branches';
import { translatorOf } from '../../../report/shell/start/page-context';

export const HOLES_SPECIFICATION: OptionSpecification = { flags: ['--json'], values: ['--port'] };

interface HolesConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

/** What `--json` prints is read by other programs: its number changes when its form does. */
export const HOLES_FORMAT = 1;

export interface ApplicationHoles {
  readonly application: string;
  readonly holes: readonly MapHole[];
  /** Set when its services are not all read on one branch. */
  readonly branches?: readonly ServicesOnBranch[];
  /** The services whose last run is kept and cannot be read: what they play is missing from the map. */
  readonly unread?: readonly string[];
}

type KeyedCalls<Called> = Omit<Called, 'scenarios'> & { readonly scenarioKeys: readonly string[] };

/** The holes as `--json` prints them: a scenario's key is named so, and `scenario` is a title. */
export interface PrintedHoles extends Omit<ApplicationHoles, 'holes'> {
  readonly format: typeof HOLES_FORMAT;
  readonly holes: readonly (
    | Extract<MapHole, { readonly kind: 'unreceivedEvent' }>
    | (Omit<Extract<MapHole, { readonly kind: 'unplayedRoute' }>, 'route'> & { readonly route: PrintedRoute })
    | (Omit<Extract<MapHole, { readonly kind: 'unmeasuredRoute' }>, 'route'> & { readonly route: PrintedRoute })
    | (Omit<Extract<MapHole, { readonly kind: 'uncalledRoute' }>, 'route'> & { readonly route: KeyedCalls<RouteServedToServices> })
  )[];
}

type PrintedRoute = Omit<ExpectedRoute, 'calls'> & { readonly calls?: KeyedCalls<RouteCalls> };

export interface HolesDependencies {
  readonly port: number;
  readonly translate: Translate<MessageKey>;
  readonly locale: string;
  /** The first server from the port on: it may stand past it, when the port was taken. */
  readonly find: (port: number) => Promise<{ readonly port: number } | undefined>;
  readonly start: (port: number) => Promise<void>;
  /** None for an application no project of the server declares. */
  readonly fetchHoles: (port: number, application: string) => Promise<ApplicationHoles | undefined>;
}

/** `semantic-cucumber holes <application> [--json]`: what no test of the application plays yet, read from the server. */
export async function runHoles(argv: readonly string[], console: HolesConsole, dependencies: HolesDependencies): Promise<ExitCode> {
  const { translate, locale } = dependencies;
  const line = readCheckedCommandLine(argv, HOLES_SPECIFICATION);
  const [application] = line.positionals;
  if (application === undefined) {
    console.err(translate('mapHoles.usage'));
    return EXIT_CODE.refused;
  }
  const server = await runningServer(dependencies);
  const answer = server === undefined ? undefined : await dependencies.fetchHoles(server.port, application);
  if (answer === undefined) {
    console.err(translate('application.unknown', { name: application }));
    return EXIT_CODE.refused;
  }
  console.out(line.has('--json') ? JSON.stringify(printedHolesOf(answer), null, 2) : holesText(answer, translate, locale));
  return 0;
}

function printedHolesOf({ holes, ...answer }: ApplicationHoles): PrintedHoles {
  return {
    format: HOLES_FORMAT,
    ...answer,
    holes: holes.map((hole) => {
      if (hole.kind === 'unreceivedEvent') return hole;
      if (hole.kind === 'uncalledRoute') return { ...hole, route: withScenarioKeys(hole.route) };
      const { calls, ...route } = hole.route;
      return { ...hole, route: { ...route, ...(calls === undefined ? {} : { calls: withScenarioKeys(calls) }) } };
    }),
  };
}

function withScenarioKeys<Called extends { readonly scenarios: readonly string[] }>({ scenarios, ...called }: Called): KeyedCalls<Called> {
  return { ...called, scenarioKeys: scenarios };
}

async function runningServer(dependencies: HolesDependencies): Promise<{ readonly port: number } | undefined> {
  const found = await dependencies.find(dependencies.port);
  if (found !== undefined) return found;
  await dependencies.start(dependencies.port);
  return dependencies.find(dependencies.port);
}

function holesText({ application, holes, branches, unread }: ApplicationHoles, translateKey: Translate<MessageKey>, locale: string): string {
  const unreadLine = unread === undefined ? [] : [translateKey('mapHoles.unread', { count: unread.length, services: new Intl.ListFormat(locale, { type: 'conjunction' }).format(unread) })];
  const apart = [...unreadLine, ...(branches === undefined ? [] : [branchesApartLine(branches, translateKey, locale)])];
  if (holes.length === 0) return [translateKey('mapHoles.none', { application }), ...apart].join('\n');
  const translate = translatorOf(translateKey as (key: string, params?: Readonly<Record<string, unknown>>) => string, locale);
  const groups = holeGroupsOf(holes).flatMap((group) => ['', translate(holeGroupHeading(group.kind, group.holes.length)), ...group.holes.map((hole) => `  ${translate(holeLine(hole))}`)]);
  return [translateKey('mapHoles.title', { application, count: holes.length }), ...apart, ...groups].join('\n');
}

// Said before the holes: the skill that fills them reads it first, and a hole between two branches may need no test.
function branchesApartLine(branches: readonly ServicesOnBranch[], translate: Translate<MessageKey>, locale: string): string {
  const and = new Intl.ListFormat(locale, { type: 'conjunction' });
  const groups = branches.map(({ branch, services }) => translate('mapHoles.branchGroup', { names: and.format(services), branch }));
  return translate('mapHoles.branchesApart', { groups: groups.join(', ') });
}
