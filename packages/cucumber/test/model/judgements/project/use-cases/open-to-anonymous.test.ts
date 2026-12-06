import { describe, expect, it } from 'vitest';
import { useCasesOpenToAnonymousOf } from '../../../../../src/model/judgements/project/use-cases/open-to-anonymous';

describe('the use cases a signed-out actor played though they ask for a signed-in one', () => {
  it('are those whose access reading found them open to anyone, in the order of the use cases', () => {
    const actions = [
      { name: 'Browse the orders', accessSignal: 'openWithoutToken' as const },
      { name: 'Add to the cart' },
      { name: 'Cancel an order', accessSignal: 'forbiddenOnAuthenticated' as const },
      { name: 'Show the wishlist', accessSignal: 'openWithoutToken' as const },
    ];

    expect(useCasesOpenToAnonymousOf(actions)).toEqual(['Browse the orders', 'Show the wishlist']);
  });
});
