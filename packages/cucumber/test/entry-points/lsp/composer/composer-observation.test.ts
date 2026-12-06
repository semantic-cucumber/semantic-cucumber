import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { composerObservation, type ObservedComposedStep } from '../../../../src/entry-points/lsp/composer/composer-observation';
import type { ObservedScenario, Touch } from '../../../../src/model/facts/run/observed-run';

const translate = createTranslator(CATALOGS.en, 'en');

const row = (table: string, change: 'created' | 'updated' | 'removed', after: Record<string, unknown>): Touch => ({ kind: 'row', database: 'default', table, change, after });
const restricted: Touch = { kind: 'mock', change: 'posted', id: 'm-1', method: 'GET', path: { kind: 'urlPath', value: '/v1/me' }, response: { status: 200, body: { userRoles: ['email_unconfirmed'] } } };
const release: Touch = { kind: 'call', method: 'POST', path: '/releases', body: { orderId: 'o-1' }, count: 1, matched: true };
const cancelled: Touch = { kind: 'message', topic: 'shop.orders', partition: 0, value: { orderId: 'o-1' }, encoding: 'json' };

const steps: ObservedComposedStep[] = [
  { line: 3, keyword: 'Given', text: 'the customer email is unconfirmed', fromBackground: true },
  { line: 1, keyword: 'Given', text: 'Alice has an order "o-1"', fromBackground: false },
  { line: 2, keyword: 'When', text: 'Alice cancels the order "o-1"', fromBackground: false },
  { line: 3, keyword: 'Then', text: 'the order "o-1" is now "CANCELLED"', fromBackground: false },
];

const observed: ObservedScenario = {
  steps: [
    { line: 4, text: 'the customer email is unconfirmed', phase: 'given', fromBackground: true, touched: [restricted] },
    { line: 11, text: 'Alice has an order "o-1"', phase: 'given', fromBackground: false, touched: [row('orders', 'created', { id: 'o-1' })] },
    {
      line: 12,
      text: 'Alice cancels the order "o-1"',
      phase: 'when',
      fromBackground: false,
      touched: [row('orders', 'updated', { id: 'o-1', status: 'CANCELLED' }), release, cancelled],
    },
    { line: 13, text: 'the order "o-1" is now "CANCELLED"', phase: 'then', fromBackground: false, touched: [row('audit', 'created', { order: 'o-1' })] },
  ],
};

describe('what an observed run gives the composer', () => {
  it('places on the box of each Given what it touched, the Background included, by the order and the text of the steps', () => {
    const { observation } = composerObservation(steps, observed, [], translate);

    expect(observation.placed.map(({ line, fromBackground, items }) => [line, fromBackground, items.map((item) => item.title)])).toEqual([
      [3, true, ['GET /v1/me']],
      [1, false, ['orders · row created']],
    ]);
  });

  it('leaves what the act and the Then touched to place, grouped by kind: databases, APIs, messages', () => {
    const { observation } = composerObservation(steps, observed, [], translate);

    expect(observation.unplaced.map(({ family, label, items }) => [family, label, items.map((item) => item.title)])).toEqual([
      ['db', 'Databases', ['orders · row updated', 'audit · row created']],
      ['api', 'APIs', ['POST /releases']],
      ['messages', 'Messages', ['shop.orders']],
    ]);
  });

  it('leaves to place what a Given touched once the author detached it from its box, the Background included', () => {
    const { observation } = composerObservation(steps, observed, [], translate, ['0:0', '1:0']);

    expect(observation.placed).toEqual([]);
    expect(observation.unplaced.find((group) => group.family === 'db')?.items.map((item) => item.title)).toEqual(['orders · row created', 'orders · row updated', 'audit · row created']);
    expect(observation.unplaced.find((group) => group.family === 'api')?.items.map((item) => item.title)).toEqual(['GET /v1/me', 'POST /releases']);
  });

  it('counts on the badge of each box the decisions that block it and the proposals left to confirm', () => {
    const { badges } = composerObservation(steps, observed, [], translate);

    expect(badges).toEqual([
      { line: 3, fromBackground: true, blocking: 1, proposed: 1 },
      { line: 1, fromBackground: false, blocking: 1, proposed: 1 },
    ]);
  });

  it('blocks a box on each word of its step tied to no field, and names those words', () => {
    const written = steps.map((step) => (step.line === 1 && !step.fromBackground ? { ...step, text: 'Alice has an order "o-1" of 3 mugs' } : step));
    const played = { steps: observed.steps.map((step) => (step.line === 11 ? { ...step, text: 'Alice has an order "o-1" of 3 mugs' } : step)) };

    const { observation, badges } = composerObservation(written, played, [], translate);

    expect(observation.placed[1]).toEqual(expect.objectContaining({ line: 1, unlinkedWords: ['3'] }));
    expect(badges[1]).toEqual({ line: 1, fromBackground: false, blocking: 2, proposed: 1 });
  });

  it('moves an item the author dropped on a Then onto that box, its fields read against the words of that Then', () => {
    const { observation, badges } = composerObservation(steps, observed, [{ item: '2:0', line: 3 }], translate);

    expect(observation.unplaced[0]?.items.map((item) => item.title)).toEqual(['audit · row created']);
    expect(observation.placed.at(-1)).toEqual({
      line: 3,
      fromBackground: false,
      items: [
        expect.objectContaining({
          id: '2:0',
          verb: 'updatedIn',
          fields: [
            { name: 'id', value: 'o-1', word: 'o-1', checked: true },
            { name: 'status', value: 'CANCELLED', word: 'CANCELLED', checked: true },
          ],
        }),
      ],
    });
    expect(badges.at(-1)).toEqual({ line: 3, fromBackground: false, blocking: 1, proposed: 2 });
  });

  it('leaves to place what a step no longer written touched, its text changed since the run', () => {
    const edited = steps.map((step) => (step.line === 1 && !step.fromBackground ? { ...step, text: 'Alice has an order "o-2"' } : step));
    const { observation } = composerObservation(edited, observed, [], translate);

    expect(observation.placed.map(({ line }) => line)).toEqual([3]);
    expect(observation.unplaced[0]?.items.map((item) => item.title)).toContain('orders · row created');
  });
});

describe('the reads of the act, apart from its effects', () => {
  const meCall: Touch = { kind: 'call', method: 'GET', path: '/v1/me', count: 2, matched: true, reads: true, servedBy: { id: 'm-1' } };
  const realm: Touch = { kind: 'call', host: 'wiremock:8080', method: 'GET', path: '/realms/shop', count: 1, matched: true, reads: true, servedBy: { id: 'static-realm' } };
  const releaseWritten: Touch = { ...release, reads: false } as Touch;
  const played: ObservedScenario = {
    steps: observed.steps.map((step) => (step.phase === 'when' ? { ...step, touched: [meCall, realm, releaseWritten] } : step)),
  };

  it('counts on the mock a Given posted the reads of the act it answered, instead of offering them to a Then', () => {
    const { observation } = composerObservation(steps, played, [], translate);

    expect(observation.placed[0]).toEqual(expect.objectContaining({ line: 3, fromBackground: true, items: [expect.objectContaining({ title: 'GET /v1/me', served: 2 })] }));
    expect(observation.unplaced.flatMap((group) => group.items.map((item) => item.title))).not.toContain('GET /v1/me');
  });

  it('keeps a read no step set up apart, under its own group: the act reads it, it is not an effect', () => {
    const { observation } = composerObservation(steps, played, [], translate);

    expect(observation.reads).toEqual({ label: 'Read by the When, set up outside the scenario', items: [expect.objectContaining({ id: '2:1', title: 'GET wiremock:8080/realms/shop' })] });
  });

  it('still offers each write of the act to a Then', () => {
    const { observation } = composerObservation(steps, played, [], translate);

    expect(observation.unplaced.find((group) => group.family === 'api')?.items.map((item) => item.title)).toEqual(['POST /releases']);
  });

  it('moves a read the author dropped on a Then onto it: whether a call took place is the author’s to check', () => {
    const { observation } = composerObservation(steps, played, [{ item: '2:1', line: 3 }], translate);

    expect(observation.reads).toBeUndefined();
    expect(observation.placed.at(-1)?.items.map((item) => item.id)).toEqual(['2:1']);
  });

  it('reads a call of an older run, which does not say whether it reads, as an effect', () => {
    const { observation } = composerObservation(steps, observed, [], translate);

    expect(observation.reads).toBeUndefined();
    expect(observation.unplaced.find((group) => group.family === 'api')?.items.map((item) => item.title)).toEqual(['POST /releases']);
  });
});

describe('an item of the act the author drops on a Given', () => {
  const search: Touch = {
    kind: 'call',
    method: 'POST',
    path: '/catalog/orders/_search',
    body: { keyword: 'dupont' },
    response: { status: 200, body: { count: 1, results: [{ orderId: 'o-1' }] } },
    count: 1,
    matched: true,
    reads: false,
  };
  const played: ObservedScenario = { steps: observed.steps.map((step) => (step.phase === 'when' ? { ...step, touched: [search] } : step)) };

  it('moves it onto that Given, as what the Given sets up: the answer the mock gives, read against the words of the Given', () => {
    const { observation } = composerObservation(steps, played, [{ item: '2:0', line: 1 }], translate);

    expect(observation.unplaced.map((group) => group.family)).not.toContain('api');
    expect(observation.placed.find((placed) => placed.line === 1 && !placed.fromBackground)?.items).toEqual([
      expect.anything(),
      expect.objectContaining({ id: '2:0', verb: 'answers', fields: expect.arrayContaining([{ name: 'results.orderId', value: 'o-1', word: 'o-1', checked: true }]) }),
    ]);
  });

  it('leaves a Given of the Background out: it belongs to every scenario of the feature', () => {
    const { observation } = composerObservation(steps, played, [{ item: '2:0', line: 3 }], translate);

    expect(observation.placed.find((placed) => placed.fromBackground)?.items.map((item) => item.id)).not.toContain('2:0');
  });
});
