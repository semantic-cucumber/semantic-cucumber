import { describe, expect, it } from 'vitest';
import type { Incompleteness } from '../../../../../../../../src/model/judgements/project/migration/incomplete-scenarios';
import { domainGroups, filterIncomplete, incompleteRows, shownFamilies, shownKinds, stepsWithProblems } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-reading';

const counts = { noUseCase: 1, classicGiven: 2, classicThen: 0, undefinedStep: 0, severalActs: 0, unassertedEffect: 0, uncalledMock: 1, missedOutage: 0, unmockedQuery: 0, earlyEmptiness: 0 };

const incompleteness: Incompleteness = {
  measuredWithRun: true,
  total: 3,
  complete: 0,
  semantic: 1,
  counts,
  scenarios: [
    { key: 'order:9', problems: [{ kind: 'classicGiven', line: 10, text: 'an order' }] },
    { key: 'call:3', problems: [{ kind: 'noUseCase', line: 5, text: 'a customer calls GET /v1/stock-alerts' }, { kind: 'classicGiven', line: 4, text: 'a call' }] },
    { key: 'order:2', problems: [{ kind: 'uncalledMock', line: 2, detail: 'accounts GET /orders' }] },
  ],
};

const scenarios = [
  { key: 'order:9', label: 'Reads an order', feature: 'features/order/read.feature', line: 9, domain: 'order', steps: 4 },
  { key: 'call:3', label: 'Lists the stock alerts', feature: 'features/stockAlerts/list.feature', line: 3, domain: 'stockAlerts', steps: 3 },
  { key: 'order:2', label: 'Reads another order', feature: 'features/order/read.feature', line: 2, domain: 'order', steps: 4 },
];

describe('the view of the incomplete scenarios', () => {
  it('lists each incomplete scenario with its place, by domain, then file, then line', () => {
    expect(incompleteRows(incompleteness, scenarios).map((row) => `${row.domain} ${row.feature}:${row.line} ${row.name}`)).toEqual([
      'order features/order/read.feature:2 Reads another order',
      'order features/order/read.feature:9 Reads an order',
      'stockAlerts features/stockAlerts/list.feature:3 Lists the stock alerts',
    ]);
  });

  it('keeps the problems of a scenario in the order of its lines', () => {
    const [, , call] = incompleteRows(incompleteness, scenarios);

    expect(call?.problems.map((problem) => problem.line)).toEqual([4, 5]);
  });

  it('isolates the scenarios having one kind of problem, and keeps them all for no kind', () => {
    const rows = incompleteRows(incompleteness, scenarios);

    expect(filterIncomplete(rows, ['classicGiven']).map((row) => row.key)).toEqual(['order:9', 'call:3']);
    expect(filterIncomplete(rows, undefined)).toHaveLength(3);
  });

  it('isolates the scenarios having any kind of a family', () => {
    const rows = incompleteRows(incompleteness, scenarios);

    expect(filterIncomplete(rows, ['noUseCase', 'uncalledMock']).map((row) => row.key)).toEqual(['order:2', 'call:3']);
  });

  it('offers a filter per family some scenario has, each scenario counted once, with its kinds', () => {
    expect(shownFamilies(incompleteness)).toEqual([
      { family: 'testGaps', count: 1, kinds: [{ kind: 'uncalledMock', count: 1, needsRun: true }] },
      {
        family: 'outOfCoverage',
        count: 2,
        kinds: [
          { kind: 'classicGiven', count: 2, needsRun: false },
          { kind: 'noUseCase', count: 1, needsRun: false },
        ],
      },
    ]);
  });

  it('offers no family of the run when there was none', () => {
    expect(shownFamilies({ ...incompleteness, measuredWithRun: false }).map((shown) => shown.family)).toEqual(['outOfCoverage']);
  });

  it('offers a filter per kind some scenario has, with its count', () => {
    expect(shownKinds(incompleteness)).toEqual([
      { kind: 'noUseCase', count: 1, needsRun: false },
      { kind: 'classicGiven', count: 2, needsRun: false },
      { kind: 'uncalledMock', count: 1, needsRun: true },
    ]);
  });

  it('offers no filter of the run when there was none: nothing measured them', () => {
    expect(shownKinds({ ...incompleteness, measuredWithRun: false }).map((shown) => shown.kind)).toEqual(['noUseCase', 'classicGiven']);
  });
});

describe('the incomplete scenarios grouped by domain', () => {
  const incompleteness: Incompleteness = {
    measuredWithRun: true,
    total: 7,
    complete: 2,
    semantic: 2,
    counts: { noUseCase: 2, classicGiven: 0, classicThen: 2, undefinedStep: 0, severalActs: 0, unassertedEffect: 0, uncalledMock: 0, missedOutage: 0, unmockedQuery: 0, earlyEmptiness: 0 },
    scenarios: [
      { key: 'order:3', problems: [{ kind: 'classicThen', line: 6 }] },
      { key: 'order:9', problems: [{ kind: 'noUseCase', line: 11 }, { kind: 'classicThen', line: 12 }] },
      { key: 'call:2', problems: [{ kind: 'noUseCase', line: 4 }] },
      { key: 'loose:1', problems: [{ kind: 'classicThen', line: 3 }] },
      { key: 'loose:5', problems: [{ kind: 'noUseCase', line: 6 }, { kind: 'classicThen', line: 7 }, { kind: 'classicThen', line: 8 }] },
    ],
  };
  const readings = [
    { key: 'order:3', label: 'Reads an order', feature: 'features/order/read.feature', line: 3, domain: 'order', steps: 4 },
    { key: 'order:9', label: 'Reads a shared order', feature: 'features/order/read.feature', line: 9, domain: 'order', steps: 4 },
    { key: 'order:20', label: 'Renames an order', feature: 'features/order/rename.feature', line: 20, domain: 'order', steps: 12 },
    { key: 'call:2', label: 'Lists the stock alerts', feature: 'features/stockAlerts/list.feature', line: 2, domain: 'stockAlerts', steps: 2 },
    { key: 'call:8', label: 'Subscribes to a stock alert', feature: 'features/stockAlerts/start.feature', line: 8, domain: 'stockAlerts', steps: 2 },
    { key: 'loose:1', label: 'Pings', feature: 'features/ping.feature', line: 1, domain: '—', steps: 2 },
    { key: 'loose:5', label: 'Pongs', feature: 'features/ping.feature', line: 5, domain: '—', steps: 4 },
  ];
  const rows = incompleteRows(incompleteness, readings);
  const shape = (groups: ReturnType<typeof domainGroups>) => groups.map((group) => `${group.domain} ${group.rows.map((row) => row.key).join(',')}`);

  it('puts the domain having the most problems first, its scenarios having the most first', () => {
    expect(shape(domainGroups(rows, readings, undefined, 'problemsDesc'))).toEqual(['order order:9,order:3', 'stockAlerts call:2', '— loose:5,loose:1']);
  });

  it('turns both orders around for the fewest problems first', () => {
    expect(shape(domainGroups(rows, readings, undefined, 'problemsAsc'))).toEqual(['stockAlerts call:2', 'order order:3,order:9', '— loose:1,loose:5']);
  });

  it('weighs the problems of a domain against the steps of all its scenarios, complete ones included', () => {
    const [order, stockAlerts] = domainGroups(rows, readings, undefined, 'problemsDesc');

    expect(order).toMatchObject({ problems: 3, steps: 20, density: 3 / 20 });
    expect(stockAlerts).toMatchObject({ problems: 1, steps: 4, density: 1 / 4 });
  });

  it('orders the domains by density, their scenarios still by their problems: a short scenario would weigh too much', () => {
    expect(shape(domainGroups(rows, readings, undefined, 'densityDesc'))).toEqual(['stockAlerts call:2', 'order order:9,order:3', '— loose:5,loose:1']);
    expect(shape(domainGroups(rows, readings, undefined, 'densityAsc'))).toEqual(['order order:3,order:9', 'stockAlerts call:2', '— loose:1,loose:5']);
  });

  it('keeps the scenarios out of any domain last, whatever the order', () => {
    expect(domainGroups(rows, readings, undefined, 'densityDesc').at(-1)?.domain).toBe('—');
    expect(domainGroups(rows, readings, undefined, 'problemsAsc').at(-1)?.domain).toBe('—');
  });

  it('counts and orders on the one kind filtered', () => {
    const groups = domainGroups(rows, readings, ['noUseCase'], 'problemsDesc');

    expect(shape(groups)).toEqual(['order order:9', 'stockAlerts call:2', '— loose:5']);
    expect(groups.map((group) => group.problems)).toEqual([1, 1, 1]);
  });

  it('breaks a tie by file, then line', () => {
    const tied = domainGroups(rows, readings, ['classicThen'], 'problemsDesc').find((group) => group.domain === 'order');

    expect(tied?.rows.map((row) => row.key)).toEqual(['order:3', 'order:9']);
  });
});

describe('the Gherkin of an incomplete scenario, its problems on their steps', () => {
  const gherkin = [
    { text: 'a customer', line: 3, role: 'context' },
    { text: 'an order', line: 6, role: 'context' },
    { text: 'the customer reads the order', line: 7, role: 'action' },
    { text: 'the order is shown', line: 8, role: 'outcome' },
  ];
  const problems = [
    { kind: 'classicThen' as const, line: 8, text: 'the order is shown' },
    { kind: 'unassertedEffect' as const, line: 7, detail: 'order' },
    { kind: 'noUseCase' as const, line: 7, text: 'the customer reads the order' },
    { kind: 'uncalledMock' as const, line: 5, detail: 'accounts GET /orders' },
  ];

  it('puts each problem on the step at its line, a step keeping all of its own', () => {
    const { steps } = stepsWithProblems(gherkin, problems, 5);

    expect(steps.map((step) => step.problems.map((problem) => problem.kind))).toEqual([[], [], ['unassertedEffect', 'noUseCase'], ['classicThen']]);
  });

  it('puts on the title of the scenario a problem no step carries', () => {
    expect(stepsWithProblems(gherkin, problems, 5).onTitle.map((problem) => problem.kind)).toEqual(['uncalledMock']);
  });

  it('tells the steps of the Background, written above the scenario', () => {
    expect(stepsWithProblems(gherkin, problems, 5).steps.map((step) => step.background)).toEqual([true, false, false, false]);
  });
});
