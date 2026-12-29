import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UseCase, UseCases } from '../../../src/runtime/use-cases/use-case';
import { forgetHttp, useHttp } from '../../../src/runtime/systems/http-client';
import { Actor } from '../../../src/runtime/actors/actor';
import { executionLog } from '../../../src/runtime/observation/execution-log';
import { enterStepPhase, forgetStepPhase } from '../../../src/model/current-step-phase';
import { beginScenarioTrace, endScenarioTrace } from '../../../src/model/scenario-trace';

const readAccount = UseCase.define({ description: 'Read my account', exec: async (_actor: Actor) => ({ status: 404, headers: {}, body: null }) });
const signIn = UseCase.define({ description: 'Sign in', exec: async (_actor: Actor) => ({ status: 200, headers: {}, body: null }) });
const gesture = UseCase.define({ description: 'Open the catalog', exec: async (_actor: Actor) => 'opened' });

beforeEach(() => {
  beginScenarioTrace(() => 'trace-1');
});
afterEach(() => {
  endScenarioTrace();
  executionLog.reset();
  forgetHttp();
  forgetStepPhase();
});

describe('the code each act of a scenario got, as the run keeps it', () => {
  it('keeps, in the order the acts ran, the HTTP code each one got', async () => {
    const customer = new Actor('Alice', 'customer');

    await customer.performs(signIn);
    await customer.performs(readAccount);

    expect(executionLog.snapshotAnsweredActs()).toEqual([
      { traceId: 'trace-1', useCase: 'Sign in', status: 200 },
      { traceId: 'trace-1', useCase: 'Read my account', status: 404 },
    ]);
  });

  it('keeps an act that got no HTTP code, so that the code before it is not taken for its own', async () => {
    await new Actor('Alice', 'customer').performs(gesture);

    expect(executionLog.snapshotAnsweredActs()).toStrictEqual([{ traceId: 'trace-1', useCase: 'Open the catalog' }]);
  });

  it('keeps the phase of the step an act ran in', async () => {
    enterStepPhase('given');
    await new Actor('Alice', 'customer').performs(signIn);
    enterStepPhase('when');
    await new Actor('Alice', 'customer').performs(readAccount);

    expect(executionLog.snapshotAnsweredActs().map((act) => act.phase)).toEqual(['given', 'when']);
  });

  it('keeps an act that threw without a code, after the codes of the acts before it', async () => {
    const cancelOrder = UseCase.define({ description: 'Cancel an order', exec: async (_actor: Actor): Promise<string> => { throw new Error('connection refused'); } });
    const customer = new Actor('Alice', 'customer');

    await customer.performs(signIn);
    await expect(customer.performs(cancelOrder)).rejects.toThrow('connection refused');

    expect(executionLog.snapshotAnsweredActs()).toStrictEqual([
      { traceId: 'trace-1', useCase: 'Sign in', status: 200 },
      { traceId: 'trace-1', useCase: 'Cancel an order' },
    ]);
  });
});

describe('the request whose answer an act got', () => {
  const orderPlaced = { status: 201, headers: {}, body: { id: 'o-7' } };
  const placeOrder = UseCases.create({
    description: 'Place an order',
    http: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: (http) => http.call({ body: { sku: 'mug' } }) },
  });

  it('names the request of the scenario the act got its answer from, the requests of the steps before it counted', async () => {
    useHttp({ send: async () => orderPlaced });
    const customer = new Actor('Alice', 'customer');

    await customer.performs(placeOrder);
    await customer.performs(placeOrder);

    expect(executionLog.snapshotAnsweredActs()).toEqual([
      { traceId: 'trace-1', useCase: 'Place an order', status: 201, request: 0 },
      { traceId: 'trace-1', useCase: 'Place an order', status: 201, request: 1 },
    ]);
  });

  it('names no request when the act answers with a response a scenario before it got', async () => {
    useHttp({ send: async () => ({ ...orderPlaced }) });
    let kept: unknown;
    const placeOnce = UseCases.create({
      description: 'Place an order once',
      http: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: async (http) => (kept ??= await http.call()) as typeof orderPlaced },
    });
    await new Actor('Alice', 'customer').performs(placeOnce);
    endScenarioTrace();
    executionLog.reset();
    beginScenarioTrace(() => 'trace-2');

    await new Actor('Charlie', 'customer').performs(placeOnce);

    expect(executionLog.snapshotAnsweredActs()).toEqual([{ traceId: 'trace-2', useCase: 'Place an order once', status: 201 }]);
  });

  it('names no request when the act answers with a response it built itself, rather than a wrong one', async () => {
    useHttp({ send: async () => orderPlaced });
    const placeAndRewrite = UseCases.create({
      description: 'Place an order and rewrite the answer',
      http: {
        route: { method: 'POST', path: '/orders' },
        access: 'public',
        exec: async (http) => ({ ...(await http.call()), status: 200 }),
      },
    });

    await new Actor('Alice', 'customer').performs(placeAndRewrite);

    expect(executionLog.snapshotAnsweredActs()).toEqual([{ traceId: 'trace-1', useCase: 'Place an order and rewrite the answer', status: 200 }]);
  });
});
