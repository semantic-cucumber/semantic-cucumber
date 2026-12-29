import { Systems, topic } from '@semantic-cucumber/system';

/** The sensors the service audited, told on the broker of the audits. */
export const auditEvents = Systems.MessageBus.create({
  name: 'bus:audit-log',
  bus: 'audit',
  topics: { audited: topic<{ readonly sensor: string }>('audited') },
});
