import { Operation, Systems } from '@semantic-cucumber/system';

// What the application asks helpdesk, never what helpdesk answers: the scenario
// decides whether helpdesk shares, refuses or is down.
const shareAnOrderReadOnly = Operation.command({
  description: 'Share an order read-only with support',
  match: {
    method: 'POST',
    // A literal: parameter names are extracted from it by the type system, so a
    // misspelt `orderId` does not compile.
    path: '/helpdesk-api/v1/orders/:orderId/shares',
    // Declarative, never a predicate: the same constraint recognises the call
    // and poses the stub. It tells a read-only share from one support may edit.
    body: { contains: [{ access: 'read-only' }] },
    // Coverage: helpdesk only answers the shop's token, so a scenario fails if the
    // application stops sending it.
    headers: { Authorization: 'Bearer helpdesk-shop' },
  },
});

// A read is a dependency, not an effect: "helpdesk is never called" does not count it.
const readAnOrder = Operation.query({
  description: 'Read an order from helpdesk',
  match: { method: 'GET', path: '/helpdesk-api/v1/orders/:orderId' },
});

export const helpdesk = Systems.ExternalAPI.create({
  name: 'helpdesk',
  operations: {
    shareReadOnly: shareAnOrderReadOnly,
    readOrder: readAnOrder,
  },
});
