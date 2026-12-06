import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../../src/vocabulary/scenario-identity';
import { buildOutbound } from '../../../../src/model/judgements/project/outbound';
import type { OutboundEffect, ScenarioModel } from '../../../../src/model/scenario-model';

const partner = (system: string, label: string): OutboundEffect => ({
  system,
  label,
  family: 'partner',
  icon: '↗',
});

const mail: OutboundEffect = { system: 'mail:outbox', label: 'Mail', family: 'mail', icon: '✉️' };

const model = (over: Partial<ScenarioModel>): ScenarioModel => ({
  feature: 'F',
  scenario: 'S',
  line: 1,
  actors: [],
  actions: [],
  outcomes: [],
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
  ...over,
  key: over.key ?? scenarioKey(over.feature ?? 'F', over.line ?? 1, over.scenario ?? 'S'),
});

describe('buildOutbound', () => {
  it('attributes the write to the act when the scenario has only one', () => {
    const models = [
      model({ actions: ['Request an access'], writes: [partner('customer-profiles', 'Add an address to a customer')] }),
    ];

    expect(buildOutbound(models).attributed).toEqual([
      { act: 'Request an access', effects: [partner('customer-profiles', 'Add an address to a customer')] },
    ]);
  });

  it('includes mail, a sending being an outbound write like any other', () => {
    const models = [model({ actions: ['Send the report'], writes: [mail] })];

    const [attributed] = buildOutbound(models).attributed;
    expect(attributed).toEqual({ act: 'Send the report', effects: [mail] });
    expect(attributed?.effects[0]?.icon).toBe('✉️');
  });

  it('merges the effects of one act across scenarios', () => {
    const models = [
      model({ actions: ['Do it'], writes: [partner('customer-profiles', 'Add an address to a customer')] }),
      model({ actions: ['Do it'], writes: [mail] }),
    ];

    expect(buildOutbound(models).attributed[0]?.effects).toEqual([
      partner('customer-profiles', 'Add an address to a customer'),
      mail,
    ]);
  });

  it('claims nothing when several acts could carry the write', () => {
    const { attributed, ambiguous } = buildOutbound([
      model({ scenario: 'Deux actes', actions: ['Open', 'Close'], writes: [mail] }),
    ]);

    expect(attributed).toEqual([]);
    expect(ambiguous).toEqual([
      { feature: 'F', scenario: 'Deux actes', effects: [mail], reason: 'several acts' },
    ]);
  });

  it('claims nothing either when the same use case is played twice', () => {
    const twice = model({
      scenario: 'Deux fois',
      actions: ['Send the reminders'],
      writes: [mail],
      gherkin: [
        { text: 'the agent sends the reminders', role: 'action', semantic: true, line: 4, operation: 'ActorPerforms' },
        { text: 'the agent sends the reminders', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms' },
      ],
    });

    expect(buildOutbound([twice], { front: false })).toMatchObject({ attributed: [], ambiguous: [{ scenario: 'Deux fois', reason: 'several acts' }] });
  });

  it('reports a write without an act (a cron, an event) as unattributed', () => {
    const { ambiguous } = buildOutbound([model({ scenario: 'Cron', actions: [], writes: [mail] })]);

    expect(ambiguous[0]).toMatchObject({ scenario: 'Cron', reason: 'no act' });
  });

  it('ignores scenarios without an outbound write', () => {
    expect(buildOutbound([model({ actions: ['List shipments'] })])).toEqual({
      attributed: [],
      ambiguous: [],
    });
  });
});
