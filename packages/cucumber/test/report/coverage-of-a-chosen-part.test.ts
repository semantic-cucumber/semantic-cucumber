import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../src/i18n';
import { glanceOf } from '../../src/model/judgements/project/project-glance';
import { formatRunSummary, summarizeRun } from '../../src/report/generation/run-summary';
import { guidanceSheetOf } from '../../src/report/pages/run-report/shared/guidance/guidance-sheet';
import { stacksLeavingOutOf } from '../../src/report/pages/run-report/shared/cases/written-unproven';
import { frontHomeInputOf } from '../../src/report/pages/run-report/front/home/front-home-input';
import { frontHealthOf } from '../../src/report/pages/run-report/front/home/front-health';
import { everyScenario, placed, reportOf, runOf } from '../model/judgements/project/run/partly-played-suite';

// The suite: « Place an order » (nominal and 401 written), « Cancel an order » (nominal written, 401 and 404 not),
// three use cases of the catalog and one an event triggers. The run played the scenario that places an order.
const partRuns = [runOf(placed, [{ method: 'POST', path: '/orders' }])];
const part = reportOf(partRuns);
const wholeRuns = everyScenario.map((model) => runOf(model));
const whole = reportOf(wholeRuns, 'whole');
const translate = createTranslator(CATALOGS.en, 'en');

describe('the end of a run that played a part of the suite chosen by hand', () => {
  it('counts the cases of the use case played, and asks none to write for the others', () => {
    const summary = summarizeRun(part, partRuns);

    expect(summary).toMatchObject({ coveredCases: 1, totalCases: 2, actions: 1, missingCases: [] });
    expect(summarizeRun(whole, wholeRuns).missingCases.map((gap) => gap.action)).toContain('Cancel an order');
  });

  it('says what its figures count, which a run of the whole suite has no need to say', () => {
    const said = 'This run played part of the suite. The coverage is computed on the use cases it played.';

    expect(formatRunSummary(summarizeRun(part, partRuns), translate)).toContain(said);
    expect(formatRunSummary(summarizeRun(whole, wholeRuns), translate)).not.toContain(said);
  });

  it('says of a case written in a scenario left out that this run did not play it', () => {
    expect(formatRunSummary(summarizeRun(part, partRuns.map((run) => ({ ...run, stack: 'postgres' }))), translate)).toContain('1 was not played by this run');
  });
});

describe('the glance of a project whose run played a part of the suite chosen by hand', () => {
  it('gives the gauges of the use case played', () => {
    expect(glanceOf(part as never, undefined).gauges.filter((gauge) => gauge.key === 'cases' || gauge.key === 'routes')).toEqual([
      { key: 'cases', percent: 50, covered: 1, total: 2 },
      { key: 'routes', percent: 100, covered: 1, total: 1 },
    ]);
  });
});

describe('the glance of a front whose run played a part of the suite chosen by hand', () => {
  const front = {
    synthesis: { score: { percent: 50, coveredCases: 4, totalCases: 8 } },
    playedPart: { synthesis: { score: { percent: 50, coveredCases: 1, totalCases: 2 } }, http: null },
    pages: [{ kind: 'page', route: '/cart', role: 'CONTENT', access: 'authenticated' as const, scenarios: [] }],
    scenarios: [],
    actionCoverage: { pages: [{ route: '/cart', touched: 1, total: 4 }] },
  };

  it('gives the cases of the use cases played, and neither the actions nor the rights, measured on the whole suite', () => {
    expect(glanceOf(front as never, undefined).gauges).toEqual([{ key: 'cases', percent: 50, covered: 1, total: 2 }]);
  });
});

describe('the sheet of a way forward after a run of a part chosen by hand', () => {
  it('lists the cases to write of the use cases played alone', () => {
    expect(JSON.stringify(guidanceSheetOf(part, 'cases'))).not.toContain('Cancel an order');
    expect(JSON.stringify(guidanceSheetOf(whole, 'cases'))).toContain('Cancel an order');
  });
});

describe('the stack a case not played is said left out by', () => {
  it('is the stack of the run', () => {
    expect(stacksLeavingOutOf({ stacks: ['postgres'], suitePlayed: 'narrowerStack' })).toEqual(['postgres']);
    expect(stacksLeavingOutOf({ stacks: ['postgres'] })).toEqual(['postgres']);
  });

  it('is none after a run of a part chosen by hand: the run left the case out, not its stack', () => {
    expect(stacksLeavingOutOf({ stacks: ['postgres'], suitePlayed: 'part' })).toBeUndefined();
  });
});

describe('the home of a front after a run of a part chosen by hand', () => {
  it('counts the cases of the use cases played', () => {
    expect(frontHomeInputOf(part).useCaseCases).toEqual({ covered: 1, total: 2 });
  });

  it('leaves the measures taken on the whole suite to a run of the whole suite: the actions touched, the rights, the checks', () => {
    const input = frontHomeInputOf(part);

    expect({ coverage: input.coverage, rights: input.rights, checks: input.checks }).toEqual({ coverage: null, rights: null, checks: { todo: [], held: [] } });
    expect(frontHomeInputOf(whole).rights).toEqual({ done: 0, total: 0 });
  });

  it('shows no gauge of the rights when they are not measured', () => {
    const gauges = frontHealthOf({ passed: 1, total: 1 }, null, { covered: 1, total: 2 }, null);

    expect(gauges.map((gauge) => gauge.label.key)).toEqual(['front.health.scenariosGreen', 'front.health.useCaseCases']);
  });
});
