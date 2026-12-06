import { NO_DOMAIN } from '../../../../../../../../analysis/sources/feature-domains';
import { isFrontCorpus } from '../../../../../../../../model/judgements/project/front-facet';
import type { IncompleteScenario } from '../../../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { SCENARIO_GROUPS, scenarioGroupsOf, type ScenarioGroup } from '../../../../../../../../model/judgements/project/migration/scenario-groups';
import type { CatalogText, ViewText } from '../../../../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../../../../support/text/capitalize-first';
import type { TreeFilter } from './tree-state';
import { domainText } from '../../../../../../../ui/text/domain-label';

export function domainNodeOf(domain: string): string {
  return `d|${domain}`;
}

/** Under a domain, a use case it plays or a group the scenarios are judged to sit in. */
export type TreePlace = { readonly useCase: string } | { readonly group: ScenarioGroup };

export function useCaseNodeOf(domain: string, place: TreePlace): string {
  return 'useCase' in place ? `u|${domain}|${place.useCase}` : `g|${domain}|${place.group}`;
}

export interface TreeScenarioReading {
  readonly key: string;
  readonly label: string;
  readonly domain: string;
  readonly feature: string;
  readonly line: number;
  readonly actions: readonly string[];
  readonly groups: readonly ScenarioGroup[];
}

export interface UseCaseNode<Scenario extends TreeScenarioReading> {
  readonly place: TreePlace;
  readonly scenarios: readonly Scenario[];
}

export interface DomainNode<Scenario extends TreeScenarioReading> {
  readonly domain: string;
  /** Its scenarios, each once though it plays several use cases. */
  readonly scenarios: number;
  readonly useCases: readonly UseCaseNode<Scenario>[];
}

export interface ScenarioPath {
  readonly domain: string;
  readonly place: TreePlace;
}

/** The scenarios by domain, then use case and group, then file and line: out of every domain comes last, the groups after the use cases. */
export function scenarioTree<Scenario extends TreeScenarioReading>(scenarios: readonly Scenario[], declaredUseCases: readonly string[]): DomainNode<Scenario>[] {
  const declared = new Set(declaredUseCases);
  const byPlace = (left: Scenario, right: Scenario) => left.feature.localeCompare(right.feature) || left.line - right.line;
  const domains = [...new Set(scenarios.map((scenario) => scenario.domain))].sort(
    (left, right) => Number(left === NO_DOMAIN) - Number(right === NO_DOMAIN) || left.localeCompare(right),
  );
  return domains.map((domain) => {
    const own = scenarios.filter((scenario) => scenario.domain === domain);
    const useCaseNames = [...new Set(own.flatMap((scenario) => scenario.actions.filter((action) => declared.has(action))))].sort();
    const groups = SCENARIO_GROUPS.filter((group) => own.some((scenario) => scenario.groups.includes(group)));
    return {
      domain,
      scenarios: own.length,
      useCases: [
        ...useCaseNames.map((name) => ({ place: { useCase: name }, scenarios: own.filter((scenario) => scenario.actions.includes(name)).sort(byPlace) })),
        ...groups.map((group) => ({ place: { group }, scenarios: own.filter((scenario) => scenario.groups.includes(group)).sort(byPlace) })),
      ],
    };
  });
}

/** Where a scenario sits in the tree: the first use case or group that holds it. */
export function pathToScenario<Scenario extends TreeScenarioReading>(tree: readonly DomainNode<Scenario>[], key: string): ScenarioPath | undefined {
  for (const domain of tree) {
    const useCase = domain.useCases.find((node) => node.scenarios.some((scenario) => scenario.key === key));
    if (useCase !== undefined) return { domain: domain.domain, place: useCase.place };
  }
  return undefined;
}

/** The tree narrowed to a text: a domain or a use case whose name matches keeps all its scenarios. */
export function filterTree<Scenario extends TreeScenarioReading>(tree: readonly DomainNode<Scenario>[], text: string): DomainNode<Scenario>[] {
  const needle = text.trim().toLowerCase();
  if (needle === '') return [...tree];
  const matches = (value: string) => value.toLowerCase().includes(needle);
  return tree.flatMap((domain) => {
    if (matches(domain.domain)) return [domain];
    const useCases = domain.useCases.flatMap((useCase) => {
      if ('useCase' in useCase.place && matches(useCase.place.useCase)) return [useCase];
      const scenarios = useCase.scenarios.filter((scenario) => matches(scenario.label));
      return scenarios.length > 0 ? [{ ...useCase, scenarios }] : [];
    });
    if (useCases.length === 0) return [];
    const kept = new Set(useCases.flatMap((useCase) => useCase.scenarios.map((scenario) => scenario.key)));
    return [{ ...domain, scenarios: kept.size, useCases }];
  });
}

export interface TreeScenarioInput {
  readonly key: string;
  readonly label?: string;
  readonly domain?: string;
  readonly feature?: string;
  readonly line?: number;
  readonly actions: readonly string[];
  readonly actors?: readonly string[];
  readonly groups?: readonly ScenarioGroup[];
}

/** What the tree reads of the model to know where the scenarios that sit beside the use cases go. */
export interface TreeModel {
  readonly actions?: readonly { readonly name: string; readonly constant?: string | null }[];
  readonly incompleteness?: { readonly scenarios: readonly IncompleteScenario[] } | null;
  readonly pages?: Parameters<typeof isFrontCorpus>[0];
}

/** The scenarios with the groups the model judges them to sit in. */
export function withTreeGroups<Scenario extends TreeScenarioInput>(scenarios: readonly Scenario[], model: TreeModel): (Scenario & { readonly groups: readonly ScenarioGroup[] })[] {
  const groups = scenarioGroupsOf(scenarios, declaredUseCasesOf(model.actions ?? []), model.incompleteness?.scenarios ?? [], { front: isFrontCorpus(model.pages ?? []) });
  return scenarios.map((scenario) => {
    const own = groups.get(scenario.key) ?? [];
    // A scenario of several When is a case of none of the use cases it plays: it sits in its group alone.
    return { ...scenario, ...(own.includes('severalActs') ? { actions: [] } : {}), groups: own };
  });
}

/** The names of the use cases declared, by a back or a front: a call named after its route declares none. */
export function declaredUseCasesOf(actions: readonly { readonly name: string; readonly constant?: string | null }[]): string[] {
  return actions.filter((action) => action.constant).map((action) => action.name);
}

/** A scenario as the tree ranges it: named as the reader reads it, out of any domain when it has none. */
export function treeReadingOf<Scenario extends TreeScenarioInput>(scenario: Scenario): TreeScenarioReading & { readonly model: Scenario } {
  const name = (scenario.label || '').replace(/^\[[^\]]*\]:\s*/, '');
  return {
    key: scenario.key,
    label: capitalizeFirst(name),
    domain: scenario.domain || NO_DOMAIN,
    feature: scenario.feature ?? '',
    line: scenario.line ?? 0,
    actions: scenario.actions,
    groups: scenario.groups ?? [],
    model: scenario,
  };
}

export interface TreeLabels<Scenario> {
  readonly readableLabel: (identifier: string) => string;
  readonly statusOf: (scenario: Scenario) => string | undefined;
  readonly statusSaid: (status: string) => ViewText;
  readonly say: (text: ViewText) => string;
}

export interface TreeStatus {
  readonly status: string;
  readonly label: ViewText;
}

export interface TreeFilterScreen {
  readonly heading: CatalogText;
  readonly all: CatalogText;
  readonly chosen: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

/** What the tree offers to narrow it: the text searched, the actors, the run results when the scenarios ran. */
export interface TreeFiltersScreen {
  readonly text: string;
  readonly actor: TreeFilterScreen;
  readonly status: TreeFilterScreen | null;
}

/** What the tree of the domains shows for its state: its filters, each domain, its use cases and their scenarios as far as they are open. */
export interface TreeScreen {
  readonly filters: TreeFiltersScreen;
  readonly domains: readonly {
    readonly node: string;
    readonly title: ViewText;
    readonly count: number;
    readonly open: boolean;
    readonly useCases:
      | readonly {
          readonly node: string;
          readonly label: ViewText;
          /** A group the scenarios are judged to sit in, beside the use cases rather than one of them. */
          readonly apart: boolean;
          readonly count: number;
          readonly open: boolean;
          readonly scenarios: readonly { readonly key: string; readonly name: string; readonly current: boolean; readonly status: TreeStatus | null }[] | null;
        }[]
      | null;
  }[];
}

// The groups the incomplete view also shows carry its words, so that the reader recognizes the same list.
const GROUP_LABELS: Readonly<Record<ScenarioGroup, CatalogText>> = {
  noUseCase: { key: 'incomplete.kind.noUseCase' },
  undefinedStep: { key: 'incomplete.kind.undefinedStep' },
  severalActs: { key: 'incomplete.kind.severalActs' },
  otherScenarios: { key: 'tree.otherScenarios' },
  gesturesOnly: { key: 'tree.gesturesOnly' },
};

export function scenarioTreeScreenOf<Scenario extends TreeScenarioInput>(
  scenarios: readonly Scenario[],
  declaredUseCases: readonly string[],
  state: TreeFilter & { readonly open: readonly string[]; readonly current: string | null },
  labels: TreeLabels<Scenario>,
): TreeScreen {
  const kept = scenarios.filter(
    (scenario) => (state.actor === '' || (scenario.actors ?? []).includes(state.actor)) && (state.status === '' || labels.statusOf(scenario) === state.status),
  );
  const filtering = state.text.trim() !== '' || state.actor !== '' || state.status !== '';
  const isOpen = (node: string) => filtering || state.open.includes(node);
  const statusOf = (scenario: Scenario): TreeStatus | null => {
    const status = labels.statusOf(scenario);
    return status ? { status, label: labels.statusSaid(status) } : null;
  };
  return {
    filters: treeFiltersScreenOf(scenarios, state, labels),
    domains: filterTree(scenarioTree(kept.map(treeReadingOf), declaredUseCases), state.text).map((domain) => {
      const domainNode = domainNodeOf(domain.domain);
      return {
        node: domainNode,
        title: domainText(domain.domain, labels.readableLabel),
        count: domain.scenarios,
        open: isOpen(domainNode),
        useCases: isOpen(domainNode)
          ? domain.useCases.map((useCase) => {
              const useCaseNode = useCaseNodeOf(domain.domain, useCase.place);
              return {
                node: useCaseNode,
                label: 'useCase' in useCase.place ? useCase.place.useCase : GROUP_LABELS[useCase.place.group],
                apart: 'group' in useCase.place,
                count: useCase.scenarios.length,
                open: isOpen(useCaseNode),
                scenarios: isOpen(useCaseNode) ? useCase.scenarios.map((scenario) => ({ key: scenario.key, name: scenario.label, current: scenario.key === state.current, status: statusOf(scenario.model) })) : null,
              };
            })
          : null,
      };
    }),
  };
}

function treeFiltersScreenOf<Scenario extends TreeScenarioInput>(scenarios: readonly Scenario[], state: TreeFilter, labels: TreeLabels<Scenario>): TreeFiltersScreen {
  const actors = [...new Set(scenarios.flatMap((scenario) => scenario.actors ?? []))].sort();
  const statuses = [...new Set(scenarios.map(labels.statusOf).filter((status): status is string => Boolean(status)))];
  return {
    text: state.text,
    actor: { heading: { key: 'tree.filter.actor' }, all: { key: 'tree.filter.allActors' }, chosen: state.actor, options: actors.map((actor) => ({ value: actor, label: capitalizeFirst(actor) })) },
    status: statuses.length
      ? {
          heading: { key: 'tree.filter.status' },
          all: { key: 'tree.filter.allStatuses' },
          chosen: state.status,
          options: statuses.map((status) => ({ value: status, label: capitalizeFirst(labels.say(labels.statusSaid(status))) })),
        }
      : null,
  };
}
