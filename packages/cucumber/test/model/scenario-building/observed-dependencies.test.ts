import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../src/vocabulary/scenario-identity';
import { actorContextOf, buildModels } from '../../../src/model/scenario-model';
import type { SystemFamily } from '../../../src/analysis/declarations/families';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';
import type { StepOccurrence } from '../../../src/analysis/sources/feature-corpus';

const mailbox: SystemFamily = { variable: 'mailbox', system: 'mail:outbox', family: 'mail', label: 'Mail', icon: '✉️', outbound: true };
const operations = [
  { name: 'refundPayment', description: 'Refund a payment', kind: 'command' as const },
  { name: 'findPayment', description: 'Find a payment', kind: 'query' as const },
];
const bindings = [{ variable: 'payments', system: 'payments:payments', view: 'payments', operations: { refund: 'refundPayment', find: 'findPayment' } }];

const occurrenceOf = (text: string, role: StepOccurrence['role'] = 'outcome'): StepOccurrence => ({
  text,
  role,
  feature: 'f.feature',
  scenario: 's',
  line: 1,
  scenarioLine: 1,
  key: scenarioKey('f.feature', 1, 's'),
});
const declarationOf = (pattern: string, fields: Partial<StepDeclaration>): StepDeclaration => ({ pattern, source: pattern, role: 'outcome', file: 'steps.ts', line: 1, ...fields });
const modelOf = (declaration: StepDeclaration, occurrence: StepOccurrence) =>
  buildModels([declaration], [occurrence], [], ['customer'], [], operations, bindings, [mailbox])[0];

describe('the dependencies a scenario shows from what its Then observes', () => {
  it('counts a command the Then sees requested as a dependency too, alongside the write it is', () => {
    const model = modelOf(declarationOf('the payment is refunded', { operation: 'Fact', checks: [{ verb: 'requested', observes: 'payments.refund' }] }), occurrenceOf('the payment is refunded'));

    expect(model?.writes).toMatchObject([{ system: 'payments:payments', label: 'Refund a payment', operation: 'refund' }]);
    expect(model?.dependencies).toMatchObject([{ name: 'payments.refund', system: 'payments:payments', key: 'payments:payments:refund', kind: 'command', failing: false }]);
  });

  it('counts a query the Then sees requested as a dependency, and as no write', () => {
    const model = modelOf(declarationOf('the payment is looked up', { operation: 'Fact', checks: [{ verb: 'requested', observes: 'payments.find' }] }), occurrenceOf('the payment is looked up'));

    expect(model?.writes).toEqual([]);
    expect(model?.dependencies).toMatchObject([{ name: 'payments.find', system: 'payments:payments', key: 'payments:payments:find', kind: 'query', failing: false }]);
  });

  it('counts a mail the Then sees sent as a dependency named by its system variable, alongside the write it is', () => {
    const model = modelOf(declarationOf('a receipt is mailed', { operation: 'Fact', checks: [{ verb: 'sent', observes: 'mailbox' }] }), occurrenceOf('a receipt is mailed'));

    expect(model?.writes).toMatchObject([{ system: 'mail:outbox', label: 'Mail', family: 'mail' }]);
    expect(model?.dependencies).toMatchObject([{ name: 'mailbox', system: 'mail:outbox', family: 'mail', failing: false }]);
  });
});

describe('the authentications a scenario shows', () => {
  it('names a signed-out actor "no credentials", the label corpora gave it', () => {
    const model = modelOf(declarationOf('the {actor} is signed out', { operation: 'ActorSignedOut', role: 'context' }), occurrenceOf('the customer is signed out', 'context'));

    expect(actorContextOf(model!, 'customer').authentications).toEqual(['no credentials']);
  });

  it('names invalid credentials given no label by their phrase, its placeholders left out', () => {
    const model = modelOf(declarationOf('the {actor} token expired', { operation: 'ActorHasInvalidCredentials', role: 'context' }), occurrenceOf('the customer token expired', 'context'));

    expect(actorContextOf(model!, 'customer').authentications).toEqual(['the token expired']);
  });
});
