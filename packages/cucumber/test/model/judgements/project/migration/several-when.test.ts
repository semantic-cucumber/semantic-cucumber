import { describe, expect, it } from 'vitest';
import { severalWhenPlacesOf } from '../../../../../src/model/judgements/project/migration/several-when';

describe('the scenarios of several When check and the end of a run name', () => {
  it('are those the judgement of the report names, each at its act too many', () => {
    const notes = severalWhenPlacesOf(
      [
        { key: 'orders:12', feature: 'features/orders.feature' },
        { key: 'alerts:3', feature: 'features/alerts.feature' },
      ],
      {
        scenarios: [
          { key: 'orders:12', problems: [{ kind: 'classicGiven', line: 13 }, { kind: 'severalActs', line: 15, text: 'the customer lists their orders' }] },
          { key: 'alerts:3', problems: [{ kind: 'classicThen', line: 6 }] },
        ],
      },
    );

    expect(notes).toEqual([{ place: 'features/orders.feature:15', text: 'the customer lists their orders' }]);
  });
});
