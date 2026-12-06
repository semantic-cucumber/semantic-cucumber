import { Operation, Systems } from '@semantic-cucumber/system';

const refundThePaymentOfAnOrder = Operation.command({
  description: 'Refund the payment of an order',
  match: { method: 'POST', path: '/refunds' },
});

/** The payment provider as orders sees it: it pays back what a customer paid. */
export const payments = Systems.ExternalAPI.create({
  backend: 'payments',
  name: 'refunds',
  operations: {
    refundPayment: refundThePaymentOfAnOrder,
  },
});
