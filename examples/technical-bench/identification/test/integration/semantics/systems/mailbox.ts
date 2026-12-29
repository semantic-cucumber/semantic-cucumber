import { derived, Operation, Systems, together } from '@semantic-cucumber/system';

const sendTheOrderMail = Operation.command({ description: 'Send an order mail', match: { method: 'POST', path: '/mailer/v1/messages' } });

const sendTheReceiptMail = Operation.command({ description: 'Send a receipt mail', match: { method: 'POST', path: '/mailer/v1/receipts' } });

export const mailbox = Systems.Mailbox.create({ backend: 'mail', name: 'outbox', operations: { orderPlaced: sendTheOrderMail, orderReceipt: sendTheReceiptMail } });

// The form under test: a message gathered under a name that is not its system's.
export const notices = together('notices', mailbox.orderPlaced);
export const digest = derived(together('digest', mailbox.orderPlaced), 'sent', (delta) => Object.values(delta.byLeaf).flat());
export const receipts = derived(together('receipts', mailbox.orderPlaced, mailbox.orderReceipt), 'sent', (delta) => Object.values(delta.byLeaf).flat());
