import { describe, expect, it } from 'vitest';
import { domainsWithoutUseCase } from '../../../../../src/model/judgements/project/use-cases/domains-without-use-case';

const actions = [
  { name: 'Read an order', constant: 'readOrder', domain: 'order' },
  { name: 'Ship a parcel', constant: 'shipParcel', domain: 'shipping' },
  { name: 'Place an order', constant: 'placeOrder', domain: '—' },
  { name: 'GET /v1/reviews', constant: null, domain: '—' },
];

describe('the domains no use case is declared in, and what their scenarios play instead', () => {
  it('counts, apart, the scenarios playing use cases of another domain, by domain, transverse use cases, and requests without a use case', () => {
    const scenarios = [
      { domain: 'reviews', actions: ['Read an order', 'Ship a parcel'] },
      { domain: 'reviews', actions: ['Read an order'] },
      { domain: 'reviews', actions: ['Place an order'] },
      { domain: 'reviews', actions: ['GET /v1/reviews'] },
      { domain: 'reviews', actions: ['An action nobody declares'] },
      { domain: 'order', actions: ['Read an order'] },
    ];

    expect(domainsWithoutUseCase(['order', 'reviews', 'shipping'], actions, scenarios)).toEqual([
      {
        domain: 'reviews',
        playedFrom: [
          { domain: 'order', scenarios: 2 },
          { domain: 'shipping', scenarios: 1 },
        ],
        playingTransverse: 1,
        playingUndeclared: 2,
      },
    ]);
  });

  it('never takes the mark of no domain for a domain the scenarios play from', () => {
    const scenarios = [
      { domain: 'get-started', actions: ['Place an order'] },
      { domain: 'get-started', actions: ['Place an order'] },
    ];

    expect(domainsWithoutUseCase(['get-started'], actions, scenarios)).toEqual([{ domain: 'get-started', playedFrom: [], playingTransverse: 2, playingUndeclared: 0 }]);
  });

  it('leaves out a domain that has a use case of its own, and the mark of no domain itself', () => {
    expect(domainsWithoutUseCase(['order', '—'], actions, [{ domain: 'order', actions: ['Read an order'] }])).toEqual([]);
  });
});
