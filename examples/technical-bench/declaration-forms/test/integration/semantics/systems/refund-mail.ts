import { Operation, Systems } from '@semantic-cucumber/system';

const sendTheNotice = Operation.command({ description: 'Mail the refund notice', match: { method: 'POST', path: '/mail/refunds' } });

export const mailbox = Systems.Mailbox.create({ name: 'mail:refunds', operations: { notice: sendTheNotice } });
