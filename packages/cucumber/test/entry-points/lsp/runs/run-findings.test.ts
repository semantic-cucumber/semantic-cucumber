import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { scenarioFindings } from '../../../../src/entry-points/lsp/runs/run-findings';
import type { FoundRun } from '../../../../src/entry-points/lsp/runs/run-models';
import { fixtureProject } from '../fixture-project';

const { root, project } = fixtureProject(
  [
    {
      path: 'semantics/systems/payments.ts',
      text: `
        import { Operation, Systems } from '@semantic-cucumber/system';
        const refundThePayment = Operation.command({ description: 'Refund the payment', match: { method: 'POST', path: '/refunds' } });
        export const payments = Systems.ExternalApi.create({ backend: 'payments', name: 'refunds', operations: { refundPayment: refundThePayment } });
      `,
    },
    {
      path: 'steps/payments.steps.ts',
      text: `
        import { Given } from '@semantic-cucumber/cucumber';
        import { payments } from '../semantics/systems/payments';
        Given.Fact('the payment provider is unavailable').applyIn(payments, (payments) => payments.unavailable());
        Given.Fact('a refund fails').applyIn(payments.refundPayment, (refund) => refund.unavailable());
      `,
    },
  ],
  [{ path: 'features/payments.feature', text: 'Feature: Payments\n\n  Scenario: An order that never pays\n    Given the payment provider is unavailable\n    And a refund fails\n' }],
);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const translate = createTranslator(CATALOGS.en, 'en');
const steps = project.stepsOf(path.join(root, 'features/payments.feature'));
const onScenario = { start: { line: 2, character: 2 }, end: { line: 2, character: 35 } };
const foundWith = (missed: string): FoundRun => ({ scenario: { key: 'k', feature: 'features/payments.feature', line: 3 }, execution: { outages: [{ system: 'payments:refunds', met: [], missed: [missed] }] }, model: {} as never, ranAt: 0 }) as FoundRun;

describe('a failure the last run put down and never met, as a problem', () => {
  it('is on the step that puts the whole system down', () => {
    const [finding] = scenarioFindings(project, foundWith('payments:refunds'), steps, onScenario, translate);

    expect(finding).toMatchObject({ kind: 'missedOutage', range: { start: { line: 3, character: 10 } } });
  });

  it('is on the step that puts one of its operations down', () => {
    const [finding] = scenarioFindings(project, foundWith('payments:refunds:refundPayment'), steps, onScenario, translate);

    expect(finding).toMatchObject({ kind: 'missedOutage', range: { start: { line: 4, character: 8 } } });
  });
});

describe('a query the last run saw called without a stub, as a problem', () => {
  const unmocked = { operation: 'payments:refunds:readRefund' };
  const found = (execution: FoundRun['execution']): FoundRun => ({ scenario: { key: 'k', feature: 'features/payments.feature', line: 3 }, execution, model: {} as never, ranAt: 0 }) as FoundRun;

  it('is on the scenario, no step posing it, and names the two ways out', () => {
    const [finding] = scenarioFindings(project, found({ unmockedQueries: [unmocked] }), steps, onScenario, translate);

    expect(finding).toMatchObject({ kind: 'unmockedQuery', range: onScenario, severity: 2 });
    expect(finding?.message).toBe('Query called without a stub in the last run, to prepare in a Given, or to be recognised by the filter of the stub a Given poses, unless this call should not be made: payments:refunds:readRefund');
  });

  it('is none for a scenario an event triggers', () => {
    expect(scenarioFindings(project, found({ unmockedQueries: [unmocked], receivedEvents: [{ id: 'refund.asked' }] }), steps, onScenario, translate)).toEqual([]);
  });
});

describe('an emptiness the last run read from the first read, as a problem', () => {
  it('is on the step that checks it', () => {
    const found = { scenario: { key: 'k', feature: 'features/payments.feature', line: 3 }, execution: { earlyEmptiness: [{ line: 5, text: 'a refund fails' }] }, model: {} as never, ranAt: 0 } as FoundRun;

    const [finding] = scenarioFindings(project, found, steps, onScenario, translate);

    expect(finding).toMatchObject({ kind: 'earlyEmptiness', severity: 2, range: { start: { line: 4, character: 8 } } });
    expect(finding?.message).toBe('Empty from the first read in the last run, perhaps before the page was drawn. Read after an anchor with once.shown(element).');
  });
});
