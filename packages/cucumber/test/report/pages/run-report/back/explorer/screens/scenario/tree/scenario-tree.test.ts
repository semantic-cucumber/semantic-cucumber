import { describe, expect, it } from 'vitest';
import { declaredUseCasesOf, filterTree, pathToScenario, scenarioTree, scenarioTreeScreenOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/tree/scenario-tree';
import type { ScenarioGroup } from '../../../../../../../../../src/model/judgements/project/migration/scenario-groups';
import { readableLabel } from '../../../../../../../../../src/report/ui/text/labels';
import { statusSaidOf } from '../../../../../../../../../src/report/ui/text/case-labels';
import { inEnglish } from '../../../../home/in-english';

const scenario = (key: string, label: string, domain: string, actions: string[], line = 1, groups: ScenarioGroup[] = []) => ({ key, label, domain, actions, groups, feature: `features/${domain}/a.feature`, line });

const scenarios = [
  scenario('order:9', 'A customer reads an order of another customer', 'order', ['Read the detail of an order'], 9),
  scenario('order:3', 'A customer reads an order', 'order', ['Read the detail of an order'], 3),
  scenario('order:20', 'A customer lists the orders', 'order', ['List the orders'], 20, ['undefinedStep']),
  scenario('order:30', 'A batch of orders is refused', 'order', ['POST /orders/batch'], 30, ['noUseCase']),
  scenario('call:2', 'Lists the stock alerts', 'stockAlerts', ['List the stock alerts', 'Read the detail of an order'], 2),
  scenario('ping:1', 'Pings', '—', [], 1, ['otherScenarios']),
];
const declared = ['Read the detail of an order', 'List the orders', 'List the stock alerts'];

describe('the tree of the scenarios', () => {
  it('ranges the scenarios by domain, then use case, then the groups they are judged to sit in, then file and line, out of any domain last', () => {
    const tree = scenarioTree(scenarios, declared);

    expect(tree.map((domain) => [domain.domain, domain.scenarios, domain.useCases.map((useCase) => [useCase.place, useCase.scenarios.map((shown) => shown.key)])])).toEqual([
      [
        'order',
        4,
        [
          [{ useCase: 'List the orders' }, ['order:20']],
          [{ useCase: 'Read the detail of an order' }, ['order:3', 'order:9']],
          [{ group: 'noUseCase' }, ['order:30']],
          [{ group: 'undefinedStep' }, ['order:20']],
        ],
      ],
      ['stockAlerts', 1, [[{ useCase: 'List the stock alerts' }, ['call:2']], [{ useCase: 'Read the detail of an order' }, ['call:2']]]],
      ['—', 1, [[{ group: 'otherScenarios' }, ['ping:1']]]],
    ]);
  });

  it('finds the domain and the use case or the group a scenario sits under, the first when there are several', () => {
    const tree = scenarioTree(scenarios, declared);

    expect(pathToScenario(tree, 'order:9')).toEqual({ domain: 'order', place: { useCase: 'Read the detail of an order' } });
    expect(pathToScenario(tree, 'order:30')).toEqual({ domain: 'order', place: { group: 'noUseCase' } });
    expect(pathToScenario(tree, 'nowhere')).toBeUndefined();
  });

  it('narrows to the scenarios whose name matches, ignoring case', () => {
    const tree = filterTree(scenarioTree(scenarios, declared), 'ANOTHER');

    expect(tree.map((domain) => [domain.domain, domain.scenarios, domain.useCases.map((useCase) => useCase.scenarios.map((shown) => shown.key))])).toEqual([['order', 1, [['order:9']]]]);
  });

  it('keeps every scenario of a use case or a domain whose name matches', () => {
    expect(filterTree(scenarioTree(scenarios, declared), 'list the orders').flatMap((domain) => domain.useCases.flatMap((useCase) => useCase.scenarios.map((shown) => shown.key)))).toEqual(['order:20']);
    expect(filterTree(scenarioTree(scenarios, declared), 'stockalerts').map((domain) => domain.domain)).toEqual(['stockAlerts']);
  });

  it('keeps the whole tree for a blank text', () => {
    const tree = scenarioTree(scenarios, declared);

    expect(filterTree(tree, '  ')).toEqual(tree);
  });
});

describe('the screen of the tree', () => {
  const raw = [
    { key: 'order:9', label: '[order]: a customer reads an order of another customer', domain: 'order', actions: ['Read the detail of an order'], actors: ['customer'], feature: 'features/order/a.feature', line: 9 },
    { key: 'order:3', label: 'a customer reads an order', domain: 'order', actions: ['Read the detail of an order'], actors: ['customer', 'merchant'], feature: 'features/order/a.feature', line: 3 },
    { key: 'order:30', label: 'A batch of orders is refused', domain: 'order', actions: ['POST /orders/batch'], actors: ['merchant'], feature: 'features/order/a.feature', line: 30, groups: ['noUseCase' as const] },
    { key: 'call:2', label: 'Lists the stock alerts', domain: 'stockAlerts', actions: ['List the stock alerts'], actors: ['merchant'], feature: 'features/stockAlerts/a.feature', line: 2 },
    { key: 'ping:1', label: 'Pings', actions: [], feature: 'features/ping.feature', line: 1, groups: ['otherScenarios' as const] },
  ];
  const statuses: Record<string, string> = { 'order:9': 'passed', 'order:3': 'failed', 'ping:1': 'flaky' };
  const treeLabels = { readableLabel, statusOf: (each: { key: string }) => statuses[each.key], statusSaid: statusSaidOf, say: inEnglish as (text: unknown) => string };
  const declaredUseCases = ['Read the detail of an order', 'List the stock alerts'];
  const unfiltered = { text: '', actor: '', status: '' };
  const filtersOffered = {
    actor: {
      heading: { key: 'tree.filter.actor' },
      all: { key: 'tree.filter.allActors' },
      chosen: '',
      options: [
        { value: 'customer', label: 'Customer' },
        { value: 'merchant', label: 'Merchant' },
      ],
    },
    status: {
      heading: { key: 'tree.filter.status' },
      all: { key: 'tree.filter.allStatuses' },
      chosen: '',
      options: [
        { value: 'passed', label: 'Passed' },
        { value: 'failed', label: 'Failed' },
        { value: 'flaky', label: 'Flaky' },
      ],
    },
  };

  it('says the domains, the use cases, the groups set apart from them and the scenarios as far as they are open, the current one marked', () => {
    expect(scenarioTreeScreenOf(raw, declaredUseCases, { ...unfiltered, open: ['d|order', 'u|order|Read the detail of an order', 'g|order|noUseCase', 'd|—'], current: 'order:3' }, treeLabels)).toEqual({
  filters: { text: '', ...filtersOffered },
  domains: [
    {
      node: 'd|order',
      title: 'Order',
      count: 3,
      open: true,
      useCases: [
        {
          node: 'u|order|Read the detail of an order',
          label: 'Read the detail of an order',
          apart: false,
          count: 2,
          open: true,
          scenarios: [
            { key: 'order:3', name: 'A customer reads an order', current: true, status: { status: 'failed', label: { key: 'status.failed' } } },
            { key: 'order:9', name: 'A customer reads an order of another customer', current: false, status: { status: 'passed', label: { key: 'status.passed' } } },
          ],
        },
        {
          node: 'g|order|noUseCase',
          label: { key: 'incomplete.kind.noUseCase' },
          apart: true,
          count: 1,
          open: true,
          scenarios: [{ key: 'order:30', name: 'A batch of orders is refused', current: false, status: null }],
        },
      ],
    },
    { node: 'd|stockAlerts', title: 'Stock alerts', count: 1, open: false, useCases: null },
    {
      node: 'd|—',
      title: { key: 'events.noDomain' },
      count: 1,
      open: true,
      useCases: [{ node: 'g|—|otherScenarios', label: { key: 'tree.otherScenarios' }, apart: true, count: 1, open: false, scenarios: null }],
    },
  ],
});
  });

  it('opens everything a text filters, on the names as shown', () => {
    expect(scenarioTreeScreenOf(raw, declaredUseCases, { ...unfiltered, text: ' A CUSTOMER ', open: [], current: null }, treeLabels)).toEqual({
  filters: { text: ' A CUSTOMER ', ...filtersOffered },
  domains: [
    {
      node: 'd|order',
      title: 'Order',
      count: 2,
      open: true,
      useCases: [
        {
          node: 'u|order|Read the detail of an order',
          label: 'Read the detail of an order',
          apart: false,
          count: 2,
          open: true,
          scenarios: [
            { key: 'order:3', name: 'A customer reads an order', current: false, status: { status: 'failed', label: { key: 'status.failed' } } },
            { key: 'order:9', name: 'A customer reads an order of another customer', current: false, status: { status: 'passed', label: { key: 'status.passed' } } },
          ],
        },
      ],
    },
  ],
});
  });

  const shownKeys = (screen: ReturnType<typeof scenarioTreeScreenOf>) =>
    screen.domains.flatMap((domain) => [domain.node, ...(domain.useCases ?? []).flatMap((useCase) => [useCase.node, ...(useCase.scenarios ?? []).map((shown) => shown.key)])]);

  it('keeps only the scenarios the actor chosen plays, the use cases and domains left empty gone, everything opened', () => {
    const screen = scenarioTreeScreenOf(raw, declaredUseCases, { ...unfiltered, actor: 'customer', open: [], current: null }, treeLabels);

    expect([shownKeys(screen), screen.filters.actor.chosen]).toEqual([['d|order', 'u|order|Read the detail of an order', 'order:3', 'order:9'], 'customer']);
  });

  it('keeps only the scenarios of the run result chosen, combined with the actor and the text', () => {
    const byStatus = scenarioTreeScreenOf(raw, declaredUseCases, { ...unfiltered, status: 'flaky', open: [], current: null }, treeLabels);
    const combined = scenarioTreeScreenOf(raw, declaredUseCases, { text: 'another', actor: 'customer', status: 'passed', open: [], current: null }, treeLabels);
    const nothingLeft = scenarioTreeScreenOf(raw, declaredUseCases, { text: '', actor: 'merchant', status: 'passed', open: [], current: null }, treeLabels);

    expect([shownKeys(byStatus), shownKeys(combined), shownKeys(nothingLeft), byStatus.filters.status?.chosen]).toEqual([
      ['d|—', 'g|—|otherScenarios', 'ping:1'],
      ['d|order', 'u|order|Read the detail of an order', 'order:9'],
      [],
      'flaky',
    ]);
  });

  it('offers no run result to filter by when no scenario ran', () => {
    const screen = scenarioTreeScreenOf(raw, declaredUseCases, { ...unfiltered, open: [], current: null }, { ...treeLabels, statusOf: () => undefined });

    expect(screen.filters).toEqual({ text: '', actor: filtersOffered.actor, status: null });
  });
});

describe('the use cases the tree groups its scenarios under', () => {
  it('are the use cases declared, those of a back as those of a front, not the calls named after their route', () => {
    const actions = [
      { name: 'Place an order', domain: 'orders', constant: 'placeOrder' },
      { name: 'POST /v1/orders', domain: 'orders' },
      { name: 'Show the customer the parcel left', domain: 'orders', constant: 'showParcelLeft' },
    ];

    expect(declaredUseCasesOf(actions)).toEqual(['Place an order', 'Show the customer the parcel left']);
  });
});
