import { Operation, Systems } from '@semantic-cucumber/system';

const asked = (path: string) => Operation.query({ description: 'Ask for a pickup', match: { method: 'POST', path } });

export const courier = Systems.ExternalApi.create({ name: 'courier', operations: { askPickup: asked('/courier/pickups') } });
