import { Operation, Systems } from '@semantic-cucumber/system';

const bookThePickup = Operation.command({ description: 'Book a pickup', match: { method: 'POST', path: '/courier/pickups' } });

const sendTheReceipt = Operation.command({ description: 'Send a receipt', match: { method: 'POST', path: '/courier/receipts' } });

export const courier = Systems.ExternalApi.create({ name: 'courier', operations: { bookPickup: bookThePickup, sendReceipt: sendTheReceipt } });
