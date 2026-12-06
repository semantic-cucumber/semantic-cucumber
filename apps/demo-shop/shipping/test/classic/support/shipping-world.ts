import { setWorldConstructor, World, type IWorldOptions } from '@cucumber/cucumber';

import { authorizationHeaderOf, type Actor } from './actors';
import { environment } from './environment';
import type { ShipmentRow } from './shipments-database';
import { testInfrastructure } from './test-infrastructure';

export type ShippingResponse = { status: number; body: unknown };

export class ShippingWorld extends World {
  private readonly actors = new Map<string, Actor>();
  private carrier: Actor & { kind: 'carrier' } = { kind: 'carrier', presentsToken: true };
  private lastResponse?: ShippingResponse;
  private shipmentsBefore?: ShipmentRow[];

  constructor(options: IWorldOptions) {
    super(options);
  }

  introduce(name: string, kind: 'customer' | 'warehouse operator'): void {
    this.actors.set(name, { kind, name });
  }

  withdrawCarrierToken(): void {
    this.carrier = { kind: 'carrier', presentsToken: false };
  }

  actorNamed(name: string): Actor {
    if (name === 'carrier') return this.carrier;
    const actor = this.actors.get(name);
    if (actor === undefined) throw new Error(`${name} was never introduced by the scenario.`);
    return actor;
  }

  // The rows are read just before the When: what the scenario's Given wrote is not an effect of it.
  async requestAs(name: string, method: string, path: string, body?: unknown): Promise<void> {
    await this.rememberShipments();
    const response = await fetch(`${environment.shippingUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...authorizationHeaderOf(this.actorNamed(name)) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    this.lastResponse = { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
  }

  async publish(topic: string, type: string, payload: { orderId: string } & Record<string, unknown>): Promise<void> {
    await this.rememberShipments();
    await testInfrastructure().publisher.publish(topic, payload.orderId, { type, payload });
  }

  response(): ShippingResponse {
    if (this.lastResponse === undefined) throw new Error('No request was sent to shipping.');
    return this.lastResponse;
  }

  shipmentsBeforeWhen(): ShipmentRow[] {
    if (this.shipmentsBefore === undefined) throw new Error('The scenario has no When.');
    return this.shipmentsBefore;
  }

  async shipmentsCreatedSinceWhen(): Promise<ShipmentRow[]> {
    const existingIds = new Set(this.shipmentsBeforeWhen().map((shipment) => shipment.id));
    return (await testInfrastructure().database.readShipments()).filter((shipment) => !existingIds.has(shipment.id));
  }

  private async rememberShipments(): Promise<void> {
    this.shipmentsBefore = await testInfrastructure().database.readShipments();
  }
}

setWorldConstructor(ShippingWorld);
