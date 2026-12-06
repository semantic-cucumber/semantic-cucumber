import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../../../../src/vocabulary/scenario-identity';

const feature = 'test/integration/features/order/confirm.feature';
const base = {
  feature,
  entities: [],
  facts: [],
  roles: [],
  rolesExplicit: false,
  scope: [],
  scopeExplicit: false,
  scopeKind: null,
  authentications: [],
  writes: [],
  dependencies: [],
  steps: 2,
  semanticSteps: 2,
};
const confirming = { ...base, scenario: 'A customer confirms an order', line: 3, key: scenarioKey(feature, 3, 'A customer confirms an order'), actors: ['customer'], actions: ['Confirm an order'], outcomes: ['200'] };
const mailing = (line: number) => ({
  ...base,
  scenario: `The confirmation is mailed ${line}`,
  line,
  key: scenarioKey(feature, line, `The confirmation is mailed ${line}`),
  actors: [],
  actions: ['Mail the order confirmation'],
  events: ['OrderConfirmed'],
  triggered: ['Mail the order confirmation'],
  outcomes: [],
});
const checked = {
  models: [confirming, mailing(9), mailing(14)],
  actions: [
    { name: 'confirmOrder', description: 'Confirm an order', routes: [{ method: 'POST', path: '/v1/order/:id/confirm' }], domain: 'order' },
    { name: 'mailConfirmation', description: 'Mail the order confirmation', routes: [], message: 'orderConfirmed', domain: 'order' },
  ],
  events: [{ name: 'orderConfirmed', id: 'OrderConfirmed', topic: 'order', domain: 'order', line: 1 }],
  featureFiles: 1,
  stepFiles: 1,
} as unknown as CheckResult;

async function useCases() {
  const window = new Window({ url: 'http://localhost/' });
  window.document.write(renderFromModel(buildReportModel(checked)));
  await window.happyDOM.waitUntilComplete();
  const document = window.document as unknown as Document;
  const cards = () =>
    Object.fromEntries(Array.from(document.querySelectorAll('#searchResults .act-card'), (card) => [card.querySelector('.catalog-card__name')?.textContent, card.querySelector('.catalog-card__figure b')?.textContent]));
  const close = async () => {
    await new Promise((settled) => setTimeout(settled));
    await window.happyDOM.close();
  };
  return { document, cards, close };
}

describe('the list of use cases', () => {
  it('counts the scenarios of a use case an event triggers, which no actor performs', async () => {
    const { cards, close } = await useCases();
    const shown = cards();
    await close();

    expect(shown).toEqual({ 'Confirm an order': '1', 'Mail the order confirmation': '2' });
  });

  it('offers to keep the use cases an event triggers, beside the actors, each with its count', async () => {
    const { document, cards, close } = await useCases();
    const options = Array.from(document.querySelectorAll('#fActorMenu .fac-opt'), (option) => option.textContent?.replace(/\s+/gu, ' ').trim());
    const byEvent = document.querySelector('#fActorMenu input[data-event]') as HTMLInputElement | null;
    byEvent?.click();
    const kept = cards();
    const label = document.querySelector('#fActorLabel')?.textContent;
    await close();

    expect(options).toEqual(['Customer1', 'Triggered by an event1']);
    expect(kept).toEqual({ 'Mail the order confirmation': '2' });
    expect(label).toBe('Triggered by an event');
  });
});
