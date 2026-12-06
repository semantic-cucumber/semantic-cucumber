import { Operation, Systems } from '@semantic-cucumber/system';

// catalog forwards the customer's own token: customers answers for whoever sent the review.
const readTheProfile = Operation.query({
  description: 'Read the profile of the signed-in customer',
  match: { method: 'GET', path: '/customers/me' },
});

/** The customers service as catalog sees it: the name of whoever reviews. */
export const customers = Systems.ExternalAPI.create({
  backend: 'customers',
  name: 'profiles',
  operations: {
    readProfile: readTheProfile,
  },
});
