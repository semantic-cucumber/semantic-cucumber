import { NO_DOMAIN } from '../../../../../../analysis/sources/feature-domains';
import type { DomainCoverage as DomainRoutes } from '../../../../../../model/judgements/project/coverage/http-coverage';
import type { ActionEntry, ReportModel } from '../../../../../../model/judgements/project/model';
import type { DomainCoverage as DomainCases } from '../../../../../../model/judgements/project/synthesis';
import type { SuitePlayed } from '../../../../../../configuration/project/run-filter';
import { coverageTier } from '../coverage-tier';
import type { CaseCell, CaseTable, DomainMatrix, DomainRoutes as RoutesCell, DomainRow, HomeDomainsView, Remedy } from './home-domains-view';
import { catalogText, type CatalogText } from '../../../../../../support/view-text';
import type { MessageKey } from '../../../../../../i18n/catalogs';
import { unprovenStandingOf } from '../../../../../../model/judgements/project/cases/unproven-standing';
import { stacksLeavingOutOf, writtenUnprovenOf, writtenUnprovenSaid } from '../../../shared/cases/written-unproven';
import type { CaseProof } from '../../../../../../model/judgements/project/cases/case-proof';

export interface HomeDomainsFacts {
  readonly synthesis: { readonly domains?: readonly DomainCases[] };
  readonly featureDomains?: ReportModel['featureDomains'];
  readonly domainCoverage: Pick<DomainRoutes, 'perDomain' | 'suggestions' | 'unclaimedTags' | 'taggedElsewhere'> | null;
  readonly actions: readonly Pick<ActionEntry, 'name' | 'constant' | 'domain' | 'cases' | 'eventCases'>[];
  readonly execution?: { readonly stacks?: readonly string[]; readonly suitePlayed?: SuitePlayed } | null;
  /** The figures count the use cases a run of a part chosen by hand played: the domains it left out are not listed. */
  readonly ofThePlayedPart?: boolean;
}

export function homeDomainsOf(facts: HomeDomainsFacts): HomeDomainsView {
  const { synthesis, featureDomains = { flat: false, names: [], orphans: [] } } = facts;
  const measured = [...(synthesis.domains ?? [])].sort((worse, better) => worse.percent - better.percent);
  const withUseCases = new Set(measured.map((domain) => domain.domain));
  const rows: DomainRow[] = [
    ...measured.map((domain) => ({
      domain: domain.domain,
      cases: { text: catalogText('home.domain.cases', { covered: domain.coveredCases, total: domain.totalCases }), percent: domain.percent, tier: coverageTier(domain.percent) },
      routes: routesOf(domain.domain, facts),
      matrix: matrixOf(domain.domain, facts),
    })),
    ...(facts.ofThePlayedPart === true ? [] : featureDomains.names)
      .filter((name) => !withUseCases.has(name))
      .map((domain) => ({ domain, cases: null, routes: routesOf(domain, facts), matrix: matrixOf(domain, facts) })),
  ];
  return { orphans: featureDomains.orphans.map((orphan) => orphan.directory), rows, flat: featureDomains.flat };
}

function routesOf(domain: string, { domainCoverage }: HomeDomainsFacts): RoutesCell {
  if (domain === NO_DOMAIN) return { state: 'none' };
  if (domainCoverage === null) return { state: 'unmeasured', hint: catalogText('home.domain.routesUnmeasured') };
  const routes = domainCoverage.perDomain.find((each) => each.domain === domain);
  const elsewhere = domainCoverage.taggedElsewhere?.find((each) => each.domain === domain);
  if (routes === undefined) return elsewhere === undefined ? noTagOf(domain, domainCoverage) : untaggedCalling(elsewhere, noTagOf(domain, domainCoverage), domainCoverage, domain);
  const note = elsewhere === undefined ? {} : { note: taggedElsewhereSaid(elsewhere, true) };
  if (routes.total === 0) return { state: 'tagWithoutRoute', hint: routes.tags === undefined ? null : catalogText('home.domain.tagWithoutRoute', { count: routes.tags.length, tags: routes.tags.join(', ') }), ...note };
  return { state: 'measured', text: catalogText('home.domain.routes', { covered: routes.covered, total: routes.total }), full: routes.covered === routes.total, ...note };
}

type TaggedElsewhere = NonNullable<NonNullable<HomeDomainsFacts['domainCoverage']>['taggedElsewhere']>[number];

/** Its routes are counted under the domain of their tag: no tag of its own to choose, unless its use cases also call a tag no domain takes. */
function untaggedCalling(elsewhere: TaggedElsewhere, noTag: Extract<RoutesCell, { state: 'noTag' }>, coverage: NonNullable<HomeDomainsFacts['domainCoverage']>, domain: string): RoutesCell {
  const suggested = (coverage.suggestions ?? []).some((each) => each.domain === domain && each.tags.length > 0);
  return suggested ? { ...noTag, hint: [taggedElsewhereSaid(elsewhere, false), ...noTag.hint] } : { state: 'noTag', hint: [taggedElsewhereSaid(elsewhere, false)], choices: [] };
}

function taggedElsewhereSaid({ tags, owners, routes }: TaggedElsewhere, also: boolean): CatalogText {
  const key: MessageKey = also ? (owners.length > 1 ? 'home.domain.alsoTaggedElsewhereShared' : 'home.domain.alsoTaggedElsewhere') : owners.length > 1 ? 'home.domain.taggedElsewhereShared' : 'home.domain.taggedElsewhere';
  return catalogText(key, { count: routes.length, tags: tags.join(', '), owners: owners.join(', ') });
}

function noTagOf(domain: string, { suggestions = [], unclaimedTags = [] }: NonNullable<HomeDomainsFacts['domainCoverage']>): Extract<RoutesCell, { state: 'noTag' }> {
  const suggested = suggestions.find((each) => each.domain === domain)?.tags ?? [];
  const declared = JSON.stringify({ [domain]: suggested.length > 0 ? suggested : ['<tag>'] })
    .replace(/^\{|\}$/g, '')
    .replace(/:/, ': ')
    .replace(/","/g, '", "');
  return {
    state: 'noTag',
    hint: [
      catalogText('home.domain.noTag'),
      ...(suggested.length > 0 ? [catalogText('home.domain.suggestedTags', { tags: suggested.join(', ') })] : []),
      catalogText('home.domain.declareTags'),
      `"domainTags": { ${declared} }`,
    ],
    choices: [...suggested, ...unclaimedTags.filter((tag) => !suggested.includes(tag)).sort()],
  };
}

function matrixOf(domain: string, facts: HomeDomainsFacts): DomainMatrix {
  const own = facts.actions.filter((action) => action.domain === domain);
  if (own.length === 0) return withoutUseCaseOf(domain, facts);
  const requested = own
    .filter((action) => action.cases.length > 0)
    .flatMap((action) => {
      const triggers = [...new Set(action.cases.map((each) => each.trigger))];
      if (triggers.length < 2 && triggers[0] === undefined) return [{ name: action.name, cases: action.cases }];
      return triggers.map((trigger) => ({ name: `${action.name} · ${trigger}`, cases: action.cases.filter((each) => each.trigger === trigger) }));
    });
  const received = own.filter((action) => (action.eventCases ?? []).length > 0).map((action) => ({ name: action.name, cases: action.eventCases ?? [] }));
  return {
    state: 'tables',
    tables: [...tableOf(catalogText('home.matrix.useCase'), requested, stacksLeavingOutOf(facts.execution)), ...tableOf(catalogText('home.matrix.useCaseByEvent'), received, stacksLeavingOutOf(facts.execution))],
  };
}

interface MatrixCase {
  readonly kind: string;
  readonly expected: boolean;
  readonly covered: boolean;
  readonly applies?: boolean;
  readonly written?: boolean;
  readonly proof?: CaseProof;
  readonly notPlayedThrough?: readonly string[];
}

// Out of the template as a 409 is: a refusal tested is never said impossible, nor counted, nor ticked.
function unowedCellOf(found: MatrixCase): CaseCell {
  if (found.covered) return { state: 'notOwed', text: catalogText('action.observed'), hint: catalogText('case.observedNotOwed') };
  if (found.written === true) return { state: 'notOwed', text: writtenStateOf(found), hint: catalogText('case.writtenNotOwed') };
  return { state: 'notApplicable', hint: catalogText(found.kind === 'notFound' ? 'case.notApplicable' : 'case.notApplicableAccessHint') };
}

function writtenStateOf(found: MatrixCase): CatalogText | null {
  if (found.proof === undefined) return null;
  return catalogText(unprovenStandingOf(found).standing === 'failed' ? 'home.matrix.unowedFailed' : 'home.matrix.unowedNotPlayed');
}

function unprovenCellOf(found: MatrixCase, stacks: readonly string[] | undefined): CaseCell {
  const unproven = writtenUnprovenOf(found, stacks);
  return { state: 'unproven', text: catalogText(unproven.status === 'failed' ? 'home.matrix.unowedFailed' : 'home.matrix.unowedNotPlayed'), hint: writtenUnprovenSaid(unproven).text };
}

function tableOf(head: CatalogText, rows: readonly { readonly name: string; readonly cases: readonly MatrixCase[] }[], stacks: readonly string[] | undefined): CaseTable[] {
  if (rows.length === 0) return [];
  const kinds = [...new Set(rows.flatMap((row) => row.cases.filter((each) => each.expected).map((each) => each.kind)))];
  const cellOf = (row: (typeof rows)[number], kind: string): CaseCell => {
    const found = row.cases.find((each) => each.expected && each.kind === kind);
    if (found === undefined) return { state: 'notApplicable', hint: null };
    if (found.applies === false) return unowedCellOf(found);
    if (!found.covered && found.written === true && found.proof !== undefined) return unprovenCellOf(found, stacks);
    return { state: found.covered ? 'covered' : 'uncovered' };
  };
  return [{ head, columns: kinds.map((kind) => catalogText(`case.${kind}` as MessageKey)), rows: rows.map((row) => ({ name: row.name, cells: kinds.map((kind) => cellOf(row, kind)) })) }];
}

function withoutUseCaseOf(domain: string, { featureDomains }: HomeDomainsFacts): DomainMatrix {
  const judged = featureDomains?.withoutUseCase?.find((each) => each.domain === domain);
  const playedFrom = judged?.playedFrom ?? [];
  const transverse = judged?.playingTransverse ?? 0;
  const undeclared = judged?.playingUndeclared ?? 0;
  const domainRule = { kind: 'domainRule' as const, label: catalogText('home.domainRule.show') };
  const remedies: Remedy[] = [
    ...playedFrom.map((other) => ({ text: catalogText('home.matrix.moveRemedy', { semantics: `semantics/domains/${domain}/`, features: `features/${other.domain}/` }), link: domainRule })),
    // A flat features/ has no folder a use case of semantics/domains/ could take its domain from.
    ...(transverse > 0 && featureDomains?.flat !== true ? [{ text: catalogText('home.matrix.declareHereRemedy', { semantics: `semantics/domains/${domain}/` }), link: domainRule }] : []),
    ...(undeclared > 0 ? [{ text: catalogText('home.matrix.rawRemedy'), link: { kind: 'example' as const, label: catalogText('incomplete.example.show') } }] : []),
  ];
  return {
    state: 'noUseCase',
    facts: [
      catalogText('home.matrix.noUseCase'),
      ...playedFrom.map((other) => catalogText('home.matrix.playsElsewhere', { count: other.scenarios, features: `features/${domain}/`, semantics: `semantics/domains/${other.domain}/` })),
      ...(transverse > 0 ? [catalogText('home.matrix.playsTransverse', { count: transverse })] : []),
      ...(undeclared > 0 ? [catalogText('home.matrix.playsRaw', { count: undeclared })] : []),
    ],
    remedies,
  };
}
