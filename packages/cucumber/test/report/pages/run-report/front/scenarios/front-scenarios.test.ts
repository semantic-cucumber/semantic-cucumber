import { describe, expect, it } from 'vitest';
import { frontJourneyOf } from '../../../../../../src/report/pages/run-report/front/scenarios/front-scenarios-view';

const pageNameOf = (route: string) => (route === '/cart' ? 'Cart' : route === '/checkout' ? 'Checkout' : route);

describe('the journey of a front scenario in its head', () => {
  it('opens the pages of the journey that are declared', () => {
    expect([frontJourneyOf(['/cart', '/payment', '/checkout'], ['/cart', '/checkout', '/orders'], pageNameOf), frontJourneyOf(undefined, ['/cart'], pageNameOf)]).toEqual([
      [
        { route: '/cart', name: 'Cart', declared: true },
        { route: '/payment', name: '/payment', declared: false },
        { route: '/checkout', name: 'Checkout', declared: true },
      ],
      [],
    ]);
  });
});
