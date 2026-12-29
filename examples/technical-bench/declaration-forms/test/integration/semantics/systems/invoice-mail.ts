import { Operation, Systems } from '@semantic-cucumber/system';

const sendTheNotice = Operation.command({ description: 'Mail the invoice notice', match: { method: 'POST', path: '/mail/invoices' } });

export const mailbox = Systems.Mailbox.create({ name: 'mail:invoices', operations: { notice: sendTheNotice } });
