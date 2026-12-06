import type { Execution } from '../../../../../../model/facts/run/execution';
import type { DomainCoverage, HttpCoverage } from '../../../../../../model/judgements/project/coverage/http-coverage';
import type { UnknownDomainTagKey } from '../../../../../../model/judgements/project/coverage/domain-tag-keys';
import type { GapQuestion, QuestionedCase } from '../../../../../../model/judgements/project/synthesis';
import type { MigrationGroup, MigrationView, QuestionView, StackMatrixView, UncoveredGroup, UncoveredView } from './home-sections-view';
import { catalogText, type CatalogText } from '../../../../../../support/view-text';
import type { HttpRoute } from '../../../../../../analysis/declarations/actions';
import type { MessageKey } from '../../../../../../i18n/catalogs';

export interface HomeUncoveredFacts {
  readonly domainCoverage: Pick<DomainCoverage, 'untestedApi' | 'untestedInTestedDomains' | 'unknownTagKeys'> | null;
  readonly http?: HttpCoverage | null;
  readonly execution: Execution | null;
  readonly routesUnsought?: true;
  /** After a run of a part chosen by hand: which of these routes the tests call is told by a run of the whole suite. */
  readonly ofThePlayedPart?: boolean;
}

/** An older model holds its question already written. */
export type LegacyQuestion = { readonly kind: GapQuestion['kind']; readonly question: string; readonly detail: string };

const nameOf = (key: string): string => key.slice(key.indexOf('|') + 1);

export function stackMatrixViewOf(execution: Execution | null): StackMatrixView | null {
  const matrix = execution?.matrix;
  if (matrix === undefined) return null;
  const divergent = new Set(matrix.divergent);
  const keys = Object.keys(matrix.scenarios).sort((first, second) => Number(divergent.has(second)) - Number(divergent.has(first)));
  return {
    sub: catalogText('home.matrix.sub', { reference: matrix.stacks[0] ?? '' }),
    stacks: matrix.stacks.map((stack) => {
      const coverage = matrix.coverage?.[stack];
      return { stack, cases: coverage === undefined ? null : catalogText('home.matrix.cases', { covered: coverage.covered, total: coverage.total }) };
    }),
    rows: keys.map((key) => ({
      key,
      name: nameOf(key),
      diverges: divergent.has(key),
      cells: matrix.stacks.map((stack) => {
        const status = matrix.scenarios[key]?.[stack];
        return { stack, status: status === undefined ? null : status === 'passed' || status === 'failed' ? status : 'other' };
      }),
    })),
  };
}

const MIGRATION_GROUPS: readonly MigrationGroup['kind'][] = ['regressions', 'ready', 'pending'];

export function migrationViewOf(execution: Execution | null): MigrationView | null {
  const migration = execution?.migration;
  if (migration === undefined) return null;
  return {
    title: catalogText('home.migration.title', { tags: migration.tags }),
    sub: catalogText('home.migration.sub', { stack: (execution?.stacks ?? []).join(' · '), marked: migration.marked, total: migration.total, tags: migration.tags }),
    groups: MIGRATION_GROUPS.flatMap((kind) =>
      migration[kind].length === 0 ? [] : [{ kind, title: catalogText(`home.migration.${kind}`), scenarios: migration[kind].map((key) => ({ key, name: nameOf(key) })) }],
    ),
  };
}

const SHOWN_GROUPS = 4;

export function uncoveredViewOf({ domainCoverage, http, execution, routesUnsought, ofThePlayedPart }: HomeUncoveredFacts): UncoveredView | null {
  if (routesUnsought === true) return null;
  if (domainCoverage === null) return { state: 'unmeasured', blind: { source: 'routeInventory', what: catalogText('blind.routeInventory.what'), effect: catalogText('blind.routeInventory.effect'), fix: catalogText('blind.routeInventory.fix') } };
  const calls = http?.calls;
  const routeKey = (route: HttpRoute): string => `${route.method.toUpperCase()} ${route.path}`;
  const called = new Set((calls?.called ?? []).map(routeKey));
  const groupOf = (name: UncoveredGroup['name'], routes: readonly HttpRoute[]): UncoveredGroup => {
    const shownRoutes = routes.map((route) => ({ method: route.method, path: route.path, called: called.has(routeKey(route)) }));
    const calledCount = shownRoutes.filter((route) => route.called).length;
    return {
      name,
      routes: shownRoutes,
      split: calls === undefined ? [] : [catalogText('home.uncovered.calledCount', { count: calledCount }), catalogText('home.uncovered.neverCount', { count: shownRoutes.length - calledCount })],
    };
  };
  const groups = [
    ...(domainCoverage.untestedInTestedDomains.length > 0 ? [groupOf(catalogText('home.uncovered.testedDomains'), domainCoverage.untestedInTestedDomains)] : []),
    ...domainCoverage.untestedApi.map((api) => groupOf(api.tag === undefined ? catalogText('apis.untagged') : { tag: api.tag }, api.routes)),
  ];
  const misnamedKeys = (domainCoverage.unknownTagKeys ?? []).map(misnamedKeyText);
  if (groups.length === 0) return { state: 'none', misnamedKeys };
  const folded = groups.slice(SHOWN_GROUPS);
  return {
    state: 'groups',
    groups,
    shownGroups: Math.min(SHOWN_GROUPS, groups.length),
    more: folded.length === 0 ? null : catalogText('home.uncovered.seeMore', { count: folded.length, routes: catalogText('home.uncovered.moreRoutes', { count: folded.reduce((sum, group) => sum + group.routes.length, 0) }) }),
    note: calls !== undefined ? [] : [catalogText(uncalledNoteOf(execution !== null, ofThePlayedPart === true))],
    misnamedKeys,
  };
}

/** Why the home does not say which of the routes without a use case the tests call. */
export function uncalledNoteOf(executed: boolean, ofThePlayedPart: boolean): 'home.uncovered.runToMeasure' | 'home.uncovered.wholeRunToMeasure' | 'cta.routes.noCallSeen' {
  if (!executed) return 'home.uncovered.runToMeasure';
  return ofThePlayedPart ? 'home.uncovered.wholeRunToMeasure' : 'cta.routes.noCallSeen';
}

function misnamedKeyText({ key, tags, closest }: UnknownDomainTagKey): CatalogText {
  const params = { key, tags: tags.join(', ') };
  return closest === undefined ? catalogText('home.uncovered.misnamedKey', params) : catalogText('home.uncovered.misnamedKeyClosest', { ...params, closest });
}

const CASE_QUESTIONS: Readonly<Record<QuestionedCase, MessageKey>> = {
  forbidden: 'question.case.forbidden',
  notFound: 'question.case.notFound',
  unauthenticated: 'question.case.unauthenticated',
  credentialsRefused: 'question.case.credentialsRefused',
};
const DEPENDENCY_QUESTIONS: Readonly<Record<string, MessageKey>> = { mail: 'question.dependency.mail', event: 'question.dependency.event' };

export function questionsViewOf(questions: readonly (GapQuestion | LegacyQuestion)[]): QuestionView[] {
  return questions.map((question) => ({ wording: wordingOf(question), kind: catalogText(`question.${question.kind}`), detail: detailOf(question) }));
}

function wordingOf(question: GapQuestion | LegacyQuestion): (CatalogText | string)[] {
  if ('question' in question) return [question.question];
  switch (question.kind) {
    case 'dependency':
      return [catalogText(DEPENDENCY_QUESTIONS[question.family] ?? 'question.dependency.other', { action: question.action, system: question.system })];
    case 'access':
      return [catalogText(`question.access.${question.signal}`, { action: question.action }), ...triggerOf(question)];
    case 'case':
      return [catalogText(CASE_QUESTIONS[question.caseKind], { action: question.action }), ...triggerOf(question)];
  }
}

function triggerOf({ trigger }: { readonly trigger?: { readonly name: string; readonly routes: readonly string[] } }): CatalogText[] {
  return trigger === undefined ? [] : [catalogText('question.case.trigger', { trigger: trigger.name, routes: trigger.routes.join(', ') })];
}

function detailOf(question: GapQuestion | LegacyQuestion): CatalogText | string {
  if ('question' in question) return question.detail;
  if (question.kind === 'dependency') return catalogText('question.failing', { system: question.system });
  if (question.kind === 'access') return catalogText(`question.access.detail.${question.signal}`);
  return catalogText(`case.${question.caseKind}` as MessageKey);
}
