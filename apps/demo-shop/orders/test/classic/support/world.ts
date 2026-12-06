import { setWorldConstructor, World } from '@cucumber/cucumber';

import { Actors } from './actors.ts';
import type { OrdersSnapshot } from './database/order-database.ts';
import { environment, type TestEnvironment } from './environment.ts';
import type { ApiResponse } from './orders-api.ts';

/** What one scenario remembers between its steps. */
export class OrdersWorld extends World {
  readonly actors = new Actors();
  private response?: ApiResponse;
  private targetedOrderId?: string;
  private beforeAction?: OrdersSnapshot;

  get env(): TestEnvironment {
    return environment();
  }

  /** Freezes what is persisted, then sends the request: "no order is changed" compares against that instant. */
  async act(targetedOrderId: string | undefined, send: () => Promise<ApiResponse>): Promise<void> {
    this.beforeAction = await this.env.database.snapshot();
    this.targetedOrderId = targetedOrderId;
    this.response = await send();
    const answeredId = (this.response.body as { id?: unknown } | undefined)?.id;
    if (this.targetedOrderId === undefined && typeof answeredId === 'string') this.targetedOrderId = answeredId;
  }

  lastResponse(): ApiResponse {
    if (this.response === undefined) throw new Error('No request was sent in this scenario.');
    return this.response;
  }

  /** The order the scenario's action was about: the one it named, or the one the service created. */
  theOrderId(): string {
    if (this.targetedOrderId === undefined) throw new Error('The action of this scenario designates no order.');
    return this.targetedOrderId;
  }

  snapshotBeforeAction(): OrdersSnapshot {
    if (this.beforeAction === undefined) throw new Error('No action was taken in this scenario.');
    return this.beforeAction;
  }
}

setWorldConstructor(OrdersWorld);
