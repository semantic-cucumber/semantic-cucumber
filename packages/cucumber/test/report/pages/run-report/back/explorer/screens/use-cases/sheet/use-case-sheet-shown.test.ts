import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { useCaseSheetShownOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet-view';

const useCase = (name: string, constant: string | null) => ({
  name,
  constant,
  domain: 'ordering',
  rights: [],
  dependencies: [],
  effects: [],
  branches: [],
  cases: [],
});
const model = { actions: [useCase('Place an order', 'PLACE_ORDER'), useCase('Cancel an order', null)], scenarios: [] } as unknown as ReportModel;

describe('the sheet of one use case, read in the model of the page', () => {
  it('is the sheet of the use case bearing the name', () => {
    const sheet = useCaseSheetShownOf(model, 'Place an order');

    expect([sheet?.name, sheet?.meta]).toEqual(['Place an order', { constant: 'PLACE_ORDER' }]);
  });

  it('is none for a name no use case bears', () => {
    expect(useCaseSheetShownOf(model, 'Refund an order')).toBeUndefined();
  });
});
