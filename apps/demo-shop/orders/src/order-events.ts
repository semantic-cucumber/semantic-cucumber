export type OrderEvent = {
  readonly type: 'OrderCancelled';
  readonly payload: { readonly orderId: string; readonly customer: string };
};

export interface OrderEventPublisher {
  publish(event: OrderEvent): Promise<void>;
}

/**
 * Connects at start-up when the broker answers, and otherwise on the first event: orders announces only its
 * cancellations, and a stack without a broker (the get started's) must still serve orders. Connecting early when it
 * can matters on RabbitMQ, where connecting declares the exchange the other services' consumers bind to. A failed
 * connection is retried on the next event.
 */
export class LazyEventPublisher implements OrderEventPublisher {
  private readonly connect: () => Promise<OrderEventPublisher>;
  private connected?: Promise<OrderEventPublisher>;

  constructor(connect: () => Promise<OrderEventPublisher>) {
    this.connect = connect;
  }

  /** Tries to connect now; false when the broker does not answer, which leaves the connection to the first event. */
  async warmUp(): Promise<boolean> {
    try {
      await (this.connected ??= this.connect());
      return true;
    } catch {
      this.connected = undefined;
      return false;
    }
  }

  async publish(event: OrderEvent): Promise<void> {
    this.connected ??= this.connect();
    try {
      await (await this.connected).publish(event);
    } catch (error) {
      this.connected = undefined;
      throw error;
    }
  }
}
