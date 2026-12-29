import { Messages, type MessageFactory } from '@semantic-cucumber/cucumber';

export type Audit = { sensor: string };

/** The auditor's format: the payload wrapped in a `record`. */
export const auditorRecord: MessageFactory = (_messageName, payload) => ({ record: payload });

/** The audits the auditor asks for, on a broker of its own. */
export const auditRequested = Messages.create<Audit>({
  bus: 'audit',
  topic: 'audits',
  name: 'AuditRequested',
  factory: 'auditor',
});
