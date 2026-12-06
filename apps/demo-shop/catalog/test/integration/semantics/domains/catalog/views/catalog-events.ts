import { Systems, topic } from '@semantic-cucumber/system';

export type CatalogEvent =
  | { type: 'PriceChanged'; payload: { sku: string; price: number; previousPrice: number } }
  | { type: 'ProductWithdrawn'; payload: { sku: string } };

/** What catalog announces to the other services on the `catalog` topic. */
export const catalogEvents = Systems.MessageBus.create({
  name: 'bus:catalog',
  topics: { catalog: topic<CatalogEvent>('catalog') },
});
