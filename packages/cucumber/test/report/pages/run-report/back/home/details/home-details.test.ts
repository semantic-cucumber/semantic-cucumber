import { describe, expect, it } from 'vitest';
import type { Execution, ExecutionSummary } from '../../../../../../../src/model/facts/run/execution';
import { homeDetailsOf, type HomeDetailsFacts } from '../../../../../../../src/report/pages/run-report/back/home/details/home-details';
import type { Incompleteness } from '../../../../../../../src/model/judgements/project/migration/incomplete-scenarios';
import type { CorpusHealth } from '../../../../../../../src/model/judgements/project/model';
import { inEnglish } from '../in-english';

const corpus = (over: Partial<CorpusHealth> = {}): CorpusHealth => ({
  features: 6,
  scenarios: 40,
  actions: 9,
  scenariosWithoutModel: 0,
  inheritedScenarios: 0,
  unnamedActions: 0,
  useCases: 11,
  ...over,
});

const summary = (over: Partial<ExecutionSummary> = {}): ExecutionSummary => ({
  passed: 38,
  failed: 2,
  pending: 0,
  skipped: 0,
  other: 0,
  total: 40,
  variants: 0,
  durationMs: 100,
  scenarios: { passed: 38, failed: 2, other: 0, total: 40 },
  ...over,
});

const execution = (over: Partial<ExecutionSummary> = {}): Execution => ({ summary: summary(over), byScenario: {} }) as Execution;

const nominal = {
  percent: 63,
  nominalScenarios: 22,
  totalScenarios: 35,
  dense: [],
};

const facts = (over: Partial<HomeDetailsFacts> = {}): HomeDetailsFacts => ({
  corpus: corpus(),
  synthesis: { nominal },
  incompleteness: {
    measuredWithRun: true,
    total: 40,
    complete: 30,
    semantic: 32,
    counts: {},
    scenarios: [],
  } as unknown as Incompleteness,
  execution: execution(),
  quality: { percent: 71, scenarios: 40, withoutModel: 0, byDomain: [] },
  scenariosPlayingNoUseCase: 5,
  ...over,
});

const details = (over: Partial<HomeDetailsFacts> = {}) => inEnglish(homeDetailsOf(facts(over))) as Record<string, unknown>;

describe('the volume of the suite (home.more.scenarios, home.more.useCases, home.more.features)', () => {
  it('counts the scenarios, the use cases and the features', () => {
    const { scenarios, useCases, features } = details();

    expect({ scenarios, useCases, features }).toEqual({
      scenarios: { value: '40', label: 'scenarios' },
      useCases: { value: '11', label: 'use cases' },
      features: { value: '6', label: 'features' },
    });
  });

  it('says they are those of the suite after a run of a part chosen by hand, whose coverage counts the use cases played', () => {
    const { scenarios, useCases, features } = details({ ofThePlayedPart: true });

    expect({ scenarios, useCases, features }).toEqual({
      scenarios: { value: '40', label: 'scenarios in the suite' },
      useCases: { value: '11', label: 'use cases in the suite' },
      features: { value: '6', label: 'features in the suite' },
    });
  });

  it('counts one of each in the singular', () => {
    const { scenarios, useCases, features } = details({
      corpus: corpus({ scenarios: 1, useCases: 1, features: 1 }),
    });

    expect({ scenarios, useCases, features }).toEqual({
      scenarios: { value: '1', label: 'scenario' },
      useCases: { value: '1', label: 'use case' },
      features: { value: '1', label: 'feature' },
    });
  });

  it('counts the actions of a model frozen before the use cases were counted', () => {
    const { useCases: _useCases, ...before } = corpus();

    expect(details({ corpus: before }).useCases).toEqual({
      value: '9',
      label: 'use cases',
    });
  });
});

describe('the scenarios passed (home.more.passed)', () => {
  it('is left to the last run of the band when the semantic scenarios are measured', () => {
    expect(details().passed).toEqual(null);
  });

  it('tells the scenarios passed of a model frozen before the band had a last run', () => {
    expect(details({ incompleteness: null }).passed).toEqual({
      value: '38/40',
      label: 'scenarios green',
    });
  });

  it('tells none without a run', () => {
    expect(details({ incompleteness: null, execution: null }).passed).toEqual(null);
  });
});

describe('the executions (home.more.executions)', () => {
  it('counts every execution and those through another way, when some scenario was replayed another way', () => {
    expect(details({ execution: execution({ total: 46, variants: 6 }) }).executions).toEqual({ value: '46', label: 'runs, of which 6 through another way' });
  });

  it('tells none when no scenario was replayed another way', () => {
    expect(details().executions).toEqual(null);
  });

  it('tells none for a run recorded before the ways of doing counted their variants', () => {
    const older = { ...summary(), variants: undefined } as unknown as ExecutionSummary;
    expect(details({ execution: execution(older) }).executions).toEqual(null);
  });
});

describe('the share of the nominal case (home.more.nominal)', () => {
  it('tells the scenarios that only play the nominal case among those of a use case, and those of none', () => {
    expect(details().nominal).toEqual({
      nominalScenarios: 22,
      totalScenarios: 35,
      label: 'use case scenarios test the nominal case (63%)',
      hint: ['35: the scenarios that can be tied to a declared use case.', '5 scenarios play no use case through a semantic step.'],
    });
  });

  it('says nothing of the scenarios of no use case when every scenario plays one', () => {
    expect(details({ corpus: corpus({ scenarios: 35 }), scenariosPlayingNoUseCase: 0 }).nominal).toEqual({
      nominalScenarios: 22,
      totalScenarios: 35,
      label: 'use case scenarios test the nominal case (63%)',
      hint: ['35: the scenarios that can be tied to a declared use case.'],
    });
  });

  it('tells nothing when no scenario plays a use case', () => {
    expect(
      details({
        synthesis: {
          nominal: {
            ...nominal,
            nominalScenarios: 0,
            totalScenarios: 0,
            percent: 0,
          },
        },
      }).nominal,
    ).toEqual(null);
  });
});

describe('the semantic rating in the details (home.more.quality)', () => {
  it('shows the rating beside the semantic scenarios', () => {
    expect(details().quality).toEqual({ percent: 71 });
  });

  it('leaves it to the band for a model frozen before the semantic scenarios', () => {
    expect(details({ incompleteness: null }).quality).toEqual(null);
  });
});
