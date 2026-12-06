import { describe, expect, it } from 'vitest';
import { linkReports } from '../../../../src/model/facts/project/cross-service';
import { arrowPayloadsFor, crossLinksFor, reactionEffects } from '../../../../src/model/judgements/application/cross-service-links';
import type { ReportModel } from '../../../../src/model/judgements/project/model';

interface Side {
  readonly emits?: string[];
  readonly receives?: string[];
  readonly pushed?: string;
  readonly received?: string;
}

function model(project: string, { emits = [], receives = [], pushed, received }: Side): ReportModel {
  const key = `${project}.feature:1|${project}`;
  return {
    project,
    emittedEvents: emits,
    events: receives.map((id) => ({ id, scenarios: 1 })),
    scenarios: [{ key, scenario: project, events: receives, emittedEvents: emits, effects: pushed === undefined ? [] : [{ family: 'push', label: 'push:client', system: 'push:client' }], stateChanges: [] }],
    execution: {
      byScenario: {
        [key]: {
          observedEffects: pushed === undefined ? [] : [{ system: 'push:client:pushed', samples: [pushed] }],
          receivedEvents: received === undefined ? [] : receives.map((id) => ({ id, samples: [received] })),
        },
      },
    },
  } as unknown as ReportModel;
}

const models = [
  model('inventory', { emits: ['StockUpdated'] }),
  model('api', { receives: ['StockUpdated'], emits: ['stockPushed'], pushed: '{"status":"down"}', received: '{"sku":"sku-9"}' }),
  model('front', { receives: ['stockPushed'] }),
];

describe("a service's links, as its report draws them", () => {
  it('follows what a producer emits to its consumer, what the consumer received and pushed, and on to the next service', () => {
    const [link] = crossLinksFor(models, linkReports(models), 'inventory');

    expect(link).toMatchObject({ eventId: 'StockUpdated', fromService: 'inventory', toService: 'api', fromIndex: 0, toIndex: 1, toReceived: ['{"sku":"sku-9"}'] });
    expect(link?.toEffects).toEqual([{ family: 'push', label: 'push:client', samples: ['{"status":"down"}'], observedIn: ['api'], checkedAbsentIn: [] }]);
    expect(link?.onward?.map((next) => `${next.fromService} → ${next.toService} (${next.eventId})`)).toEqual(['api → front (stockPushed)']);
  });

  it('gives a consumer the link it came by, without unfolding what lies upstream', () => {
    const links = crossLinksFor(models, linkReports(models), 'api');

    expect(links.map((link) => `${link.fromService} → ${link.toService}`)).toEqual(['inventory → api', 'api → front']);
    expect(links[0]?.onward).toBeUndefined();
  });

  it('unfolds no hop past a consumer whose scenario receiving the event pushes nothing, though another of its scenarios does', () => {
    const consumer = model('api', { receives: ['StockUpdated', 'OrderRenamed'], emits: ['stockPushed'] });
    const split = {
      ...consumer,
      scenarios: [
        { ...consumer.scenarios[0]!, key: 'ignore.feature:1|ignore', events: ['StockUpdated'], emittedEvents: [] },
        { ...consumer.scenarios[0]!, key: 'rename.feature:1|rename', events: ['OrderRenamed'], emittedEvents: ['stockPushed'] },
      ],
    } as ReportModel;
    const loaded = [models[0]!, split, models[2]!];

    const [link] = crossLinksFor(loaded, linkReports(loaded), 'inventory');

    expect(link?.onward).toEqual([]);
  });

  it('has none for a service no event reaches nor leaves', () => {
    expect(crossLinksFor([...models, model('alone', {})], linkReports(models), 'alone')).toEqual([]);
  });
});

describe('what each arrow of an application carried', () => {
  it("gives an arrow the producer's message at its run and the consumer's at its own, and how many scenarios receive it", () => {
    const producer = { ...model('inventory', { emits: ['StockUpdated'] }), execution: { byScenario: { 'inventory.feature:1|inventory': { observedEffects: [{ system: 'bus:inventory', samples: ['{"type":"StockUpdated","id":"sku-9"}'] }] } } } } as unknown as ReportModel;
    const loaded = [producer, models[1]!, models[2]!];
    const exchanges = { services: [], edges: linkReports(loaded), loose: [{ eventId: 'OrderCancelled', fromService: 'api' }] };

    expect(arrowPayloadsFor(loaded, exchanges)).toEqual([
      { fromService: 'inventory', toService: 'api', eventId: 'StockUpdated', published: '{"type":"StockUpdated","id":"sku-9"}', received: '{"sku":"sku-9"}', receivers: 1 },
      { fromService: 'api', toService: 'front', eventId: 'stockPushed', receivers: 1 },
      { fromService: 'api', eventId: 'OrderCancelled', receivers: 0 },
    ]);
  });
});

describe('what an arrow carried, as the map measures what its producer emits', () => {
  const front = (run: object) =>
    ({
      project: 'front',
      systems: [{ name: 'live', family: 'push', observed: false }],
      scenarios: [],
      execution: { byScenario: { 'parcel.feature:3|Follow a parcel': run } },
    }) as unknown as ReportModel;
  const pushed = { system: 'live:mute', samples: ['{"orderId":"o-1"}'] };
  const publishedBy = (producer: ReportModel) =>
    arrowPayloadsFor([producer], { services: [], edges: [], loose: [{ eventId: 'mute', fromService: 'front' }] })[0]?.published;

  it('gives a push on a channel named after its view, asserted or not', () => {
    expect(publishedBy(front({ observedEffects: [pushed] }))).toBe('{"orderId":"o-1"}');
    expect(publishedBy(front({ silentEffects: [pushed] }))).toBe('{"orderId":"o-1"}');
  });

  it('gives what a scenario not migrated yet pushed, never what it put on a bus', () => {
    expect(publishedBy(front({ effectsWhileNotMigrated: [pushed] }))).toBe('{"orderId":"o-1"}');
    expect(publishedBy(front({ effectsWhileNotMigrated: [{ system: 'bus:orders', samples: ['{"type":"mute"}'] }] }))).toBeUndefined();
  });
});

// The mail of OrderConfirmed was « the reaction of its 5 scenarios », two of which check no mail leaves.
describe('what a consumer does with an event, scenario by scenario', () => {
  const mail = { family: 'mail', label: 'Send an order-confirmed mail', system: 'mail:outbox:orderConfirmed' };
  const scenario = (name: string, use: { declares?: boolean; checksAbsent?: boolean } = {}) => ({
    key: `notify.feature:1|${name}`,
    scenario: name,
    events: ['OrderConfirmed'],
    effects: use.declares === true ? [mail] : [],
    absences: use.checksAbsent === true ? [{ family: 'mail', label: 'mail:outbox', system: 'mail:outbox' }] : [],
    stateChanges: [],
  });
  const sent = { observedEffects: [{ system: 'mail:outbox:orderConfirmed', samples: ['{"to":"alice"}'] }] };
  const consumer = {
    project: 'notifications',
    scenarios: [scenario('mailed', { declares: true }), scenario('mailed unchecked'), scenario('duplicate', { checksAbsent: true }), scenario('stock shortage')],
    execution: { byScenario: { 'notify.feature:1|mailed': sent, 'notify.feature:1|mailed unchecked': { silentEffects: sent.observedEffects } } },
  } as unknown as ReportModel;

  it('says in which scenarios the run saw the reaction, a phrase checking it or not', () => {
    expect(reactionEffects(consumer, 'OrderConfirmed')[0]?.observedIn).toEqual(['mailed', 'mailed unchecked']);
  });

  it('names apart the scenarios that check it does not happen', () => {
    expect(reactionEffects(consumer, 'OrderConfirmed')[0]?.checkedAbsentIn).toEqual(['duplicate']);
  });

  it('says a reaction declared and never seen as such', () => {
    const silent = { ...consumer, execution: { byScenario: {} } } as unknown as ReportModel;

    expect(reactionEffects(silent, 'OrderConfirmed')[0]?.observedIn).toEqual([]);
  });
});
