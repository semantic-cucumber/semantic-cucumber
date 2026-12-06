import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { useCasesInputOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/list/use-case-view';

describe('what the use cases screen reads in the model of the page', () => {
  it('reads the use cases, the scenarios, the incompleteness and the natures of the actors', () => {
    const model = {
      actions: [{ name: 'Place an order' }],
      scenarios: [{ scenario: 'Places' }],
      incompleteness: { counts: { noUseCase: 2 } },
      actorKinds: { alice: 'person' },
    };

    const input = useCasesInputOf(model as unknown as ReportModel);

    expect(input).toEqual({ useCases: model.actions, scenarios: model.scenarios, incompleteness: model.incompleteness, actorKinds: model.actorKinds });
  });

  it('reads no scenario and no nature from a model that has none', () => {
    const input = useCasesInputOf({ actions: [] } as unknown as ReportModel);

    expect([input.scenarios, input.actorKinds]).toEqual([[], {}]);
  });
});
