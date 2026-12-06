import { Operation, Systems } from '@semantic-cucumber/system';

const createALabel = Operation.command({
  description: 'Create a parcel label',
  match: { method: 'POST', path: '/labels' },
});

const cancelALabel = Operation.command({
  description: 'Cancel a parcel label',
  match: { method: 'DELETE', path: '/labels/:trackingNumber' },
});

/** The carrier, a partner outside the shop: it labels the parcels it is handed. */
export const carrier = Systems.ExternalAPI.create({
  backend: 'carrier',
  name: 'labels',
  operations: {
    createLabel: createALabel,
    cancelLabel: cancelALabel,
  },
});
