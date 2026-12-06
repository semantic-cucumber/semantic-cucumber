import { describe, expect, it } from 'vitest';
import { caseApplies, isDecidable, isReadAction, namesNoResource, shapeOf, type ActionShape } from '../../../../../src/model/judgements/project/cases/case-applicability';

const resourceless = (namesNoResource: boolean): ActionShape => ({ namesNoResource });

describe('namesNoResource', () => {
  it('recognises an action whose routes carry no path parameter, whatever their method', () => {
    expect(namesNoResource([{ method: 'GET', path: '/v1/order-history' }])).toBe(true);
    expect(namesNoResource([{ method: 'POST', path: '/v1/order-history' }])).toBe(true);
  });

  it('does not take a route under a parent, which can be missing, for one naming no resource', () => {
    expect(namesNoResource([{ method: 'GET', path: '/v1/orders/:orderId/products' }])).toBe(false);
    expect(namesNoResource([{ method: 'POST', path: '/v1/orders/{orderId}/products' }])).toBe(false);
  });

  it('does not decide for an action without any declared route', () => {
    expect(namesNoResource([])).toBe(false);
  });
});

describe('isReadAction', () => {
  it('recognises an action that only reads, a list or a resource', () => {
    expect(isReadAction([{ method: 'GET', path: '/v1/order-history' }])).toBe(true);
    expect(isReadAction([{ method: 'get', path: '/v1/orders/:orderId' }, { method: 'HEAD', path: '/v1/orders/:orderId' }])).toBe(true);
  });

  it('rules out an action with a writing route, or with no known route', () => {
    expect(isReadAction([{ method: 'GET', path: '/v1/order-history' }, { method: 'DELETE', path: '/v1/order-history/:id' }])).toBe(false);
    expect(isReadAction([])).toBe(false);
  });
});

describe('cases that do not apply and ambiguous cases', () => {
  it('does not owe a 404 to a POST without path parameter, but owes it to a POST on a resource', () => {
    expect(caseApplies('notFound', shapeOf({ routes: [{ method: 'POST', path: '/v1/orders' }] }))).toBe(false);
    expect(caseApplies('notFound', shapeOf({ routes: [{ method: 'POST', path: '/v1/orders/:id' }] }))).toBe(true);
  });

  it('owes a 404 a scenario checks, though no path parameter names the resource: an id in the body', () => {
    const restock = shapeOf({ routes: [{ method: 'POST', path: '/restocks' }] });
    expect(caseApplies('notFound', restock, 'authenticated', true)).toBe(true);
    expect(caseApplies('notFound', restock, 'authenticated', false)).toBe(false);
  });

  it('an action without a resource has no "resource not found" case, the rest applies', () => {
    expect(caseApplies('notFound', resourceless(true))).toBe(false);
    expect(caseApplies('notFound', resourceless(false))).toBe(true);
    expect(caseApplies('forbidden', resourceless(true))).toBe(true);
  });

  it('only an expected and applicable case counts', () => {
    expect(isDecidable({ expected: true, applies: true })).toBe(true);
    expect(isDecidable({ expected: true, applies: false })).toBe(false);
    expect(isDecidable({ expected: false, applies: true })).toBe(false);
  });
});

describe('the cases an access rules out', () => {
  it('rules out a caller without a token and a refusal on a public route', () => {
    expect(caseApplies('unauthenticated', resourceless(false), 'public')).toBe(false);
    expect(caseApplies('forbidden', resourceless(false), 'public')).toBe(false);
    expect(caseApplies('nominal', resourceless(false), 'public')).toBe(true);
  });

  it('expects refused credentials, not a caller without a token, on a login route', () => {
    expect(caseApplies('credentialsRefused', resourceless(true), 'login')).toBe(true);
    expect(caseApplies('unauthenticated', resourceless(true), 'login')).toBe(false);
    expect(caseApplies('forbidden', resourceless(true), 'login')).toBe(false);
  });

  it('owes a caller without a token, not a refusal of a signed-in one, to a route any signed-in caller may call', () => {
    expect(caseApplies('unauthenticated', resourceless(false), 'authenticated')).toBe(true);
    expect(caseApplies('forbidden', resourceless(false), 'authenticated')).toBe(false);
  });

  it('owes both refusals to a route that asks for a right, and to one whose access is unread', () => {
    expect(caseApplies('unauthenticated', resourceless(false), 'restricted')).toBe(true);
    expect(caseApplies('forbidden', resourceless(false), 'restricted')).toBe(true);
    expect(caseApplies('unauthenticated', resourceless(false))).toBe(true);
    expect(caseApplies('forbidden', resourceless(false))).toBe(true);
    expect(caseApplies('credentialsRefused', resourceless(false))).toBe(false);
  });

  it('still owes a 404 only to a route naming a resource, whatever its access', () => {
    expect(caseApplies('notFound', resourceless(true), 'public')).toBe(false);
    expect(caseApplies('notFound', resourceless(false), 'public')).toBe(true);
  });
});
