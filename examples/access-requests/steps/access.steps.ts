import { Given, immediately, Then, When, within } from '@semantic-cucumber/cucumber';
import { requestAccess } from '../semantics/domains/access/use-cases';
import { accessRequests } from '../semantics/domains/access/views/access-requests.db';
import { helpdesk } from '../semantics/systems/helpdesk';

// Bound to the order: an unbound stub would answer for the whole route, and two
// orders of one scenario would step on each other.
Given.Fact('the order {orderId:string} exists in helpdesk').applyIn(helpdesk.readOrder, (readOrder, { orderId }) =>
  readOrder.whenParams({ orderId }).succeedsWith(200, { id: orderId }),
);

When.ActorPerforms('{actor} requests a support access to the order {orderId:string}', ({ actor: customer, orderId }) =>
  customer.performs(requestAccess, { orderId }),
);

// No callback: the library compares the status, and the report shows the 403
// without running anything.
Then.HttpStatus('{actor} receives {int}');

Then.Fact('the order {orderId:string} is shared read-only with support').requested(helpdesk.shareReadOnly, (calls, { orderId }) =>
  calls.should.contain({ params: { orderId } }),
);

Then.Fact('no order is shared with support').not.requested(helpdesk.shareReadOnly, immediately());

// The whole API, not the operation next door: an operation added tomorrow is
// covered by this phrase too.
Then.Fact('helpdesk is never called').not.requested(helpdesk, immediately());

// The facet says in the source what the phrase asserts: a creation. `within`
// because the request is recorded after the response — the phrase is replayed
// from the same mark instead of a waiting step in the Gherkin.
Then.Fact('an access request is recorded for order {orderId:string}')
  .createdIn(
    accessRequests.tables.request,
    within('5s'),
    (created, { orderId }) => created.should.contain({ order_id: orderId }),
  );

// A state, not a change: no mark, the question is asked now.
Then.Fact('no access request is recorded for order {orderId:string}').holdsIn(
  accessRequests,
  (requests, { orderId }) => requests.ofOrder(orderId),
  (found) => found.should.beEmpty(),
);
