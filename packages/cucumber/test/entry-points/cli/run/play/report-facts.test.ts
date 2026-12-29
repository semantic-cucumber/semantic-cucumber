import { describe, expect, it } from 'vitest';
import { reportFactsOf, type ReportFactsSources } from '../../../../../src/entry-points/cli/run/play/report-facts';

const WHOLE: ReportFactsSources = { scope: { partial: false, narrowed: false }, output: { keepsSuiteModel: false, suiteModelHere: true }, played: { features: 'features', steps: '.' } };

describe('what run tells the formatter of its report', () => {
  it('gives a run of the whole suite its place in the history, on the curve of no stack', () => {
    expect(reportFactsOf(WHOLE)).toEqual({ partial: false, suitePlayed: 'whole', keepsSuiteModel: false, suiteModelHere: true, history: { label: '' }, features: 'features', steps: '.' });
  });

  it('gives a run on a stack the curve of that stack, with the tags it plays', () => {
    expect(reportFactsOf({ ...WHOLE, scope: { partial: false, narrowed: true, stack: { label: 'mysql', tags: '@mysql' } } })).toMatchObject({ suitePlayed: 'narrowerStack', history: { label: 'mysql', tags: '@mysql' } });
  });

  it('gives a partial run no place in the history, and keeps the model of the suite', () => {
    const facts = reportFactsOf({ ...WHOLE, scope: { partial: true, narrowed: true }, output: { keepsSuiteModel: true, suiteModelHere: true } });

    expect(facts).toMatchObject({ partial: true, suitePlayed: 'part', keepsSuiteModel: true });
    expect(facts).not.toHaveProperty('history');
  });

  it('leaves what a Cucumber profile plays to the formatter, which reads it from the run', () => {
    expect(reportFactsOf({ ...WHOLE, profiled: true })).not.toHaveProperty('suitePlayed');
  });

  // Given a source, the formatter takes it for declared: a front would show the routes of a file it does not serve.
  it('names a route inventory only when one is declared, and the routes left out of it', () => {
    expect(reportFactsOf(WHOLE)).not.toHaveProperty('routes');
    expect(reportFactsOf({ ...WHOLE, routes: 'openapi.yaml', routesExclude: '/health' })).toMatchObject({ routes: 'openapi.yaml', routesExclude: '/health' });
  });
});
