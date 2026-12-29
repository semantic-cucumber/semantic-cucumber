import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../../src/vocabulary/scenario-identity';
import type { CheckResult } from '../../../../src/model/check';
import type { SystemFamily } from '../../../../src/analysis/declarations/families';
import type { OutboundEffect, ScenarioModel } from '../../../../src/model/scenario-model';
import { actorSetting } from '../../actor-setting';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import { buildReportModel } from '../../../../src/model/judgements/project/model';
import { variantName } from '../../../../src/configuration/project/variant-names';
import type { HttpAccess } from '../../../../src/vocabulary/outcome-kind';

function scenario(over: Partial<ScenarioModel>): ScenarioModel {
  return {
    feature: 'test/integration/features/order/x.feature',
    scenario: 'un scénario',
    line: 1,
    actors: [],
    actions: [],
    outcomes: [],
    entities: [],
    actorSettings: [],
    resourceScope: [],
    resourceScopeExplicit: false,
    writes: [],
    dependencies: [],
    ...over,
    key:
      over.key ??
      scenarioKey(over.feature ?? 'test/integration/features/order/x.feature', over.line ?? 1, over.scenario ?? 'un scénario'),
  };
}

// buildReportModel reads only models, actions and featureFiles: a cast says so without building the rest.
function resultOf(models: ScenarioModel[], actions: CheckResult['actions'] = [], featureFiles = 0): CheckResult {
  return { models, actions, featureFiles, stepFiles: 0 } as unknown as CheckResult;
}

const profiles: OutboundEffect = { system: 'address-book', label: 'Grant access', family: 'partner', icon: '↗' };

describe('buildReportModel — three-state rights', () => {
  it('concludes allowed as soon as a 2xx is established', () => {
    const model = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Lire une commande'], outcomes: ['200'] })]));
    expect(model.actions[0]?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
  });

  it('concludes refused on authentication grounds when the only verdict is 401', () => {
    const model = buildReportModel(resultOf([scenario({ actors: ['unauthenticated client'], actions: ['Envoyer les rappels'], outcomes: ['401'] })]));
    expect(model.actions[0]?.rights[0]).toEqual({ actor: 'unauthenticated client', grant: 'refused', reason: 'auth' });
  });

  it('leaves the ground of a bare 403 undetermined: the analysis cannot tell role from scope', () => {
    const model = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['403'] })]));
    expect(model.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: null });
  });

  it('puts a refusal down to the role when it came under roles a scenario set on purpose, beside a conflict under the same roles by default', () => {
    const models = [
      scenario({ scenario: 'refused as a reader', actors: ['clerk'], actions: ['Archive an order'], outcomes: ['403'], actorSettings: [actorSetting('clerk', { roles: ['reader'], rolesExplicit: true })] }),
      scenario({ scenario: 'in conflict', line: 2, actors: ['clerk'], actions: ['Archive an order'], outcomes: ['409'], actorSettings: [actorSetting('clerk', { roles: ['reader'] })] }),
    ];
    expect(buildReportModel(resultOf(models)).actions[0]?.rights).toEqual([{ actor: 'clerk', grant: 'refused', reason: 'role' }]);
  });

  it('stays allowed despite a 403 when another state gives a 2xx', () => {
    const models = [
      scenario({ actors: ['merchandiser'], actions: ['Publier'], outcomes: ['200'] }),
      scenario({ actors: ['merchandiser'], actions: ['Publier'], outcomes: ['403'], actorSettings: [actorSetting('merchandiser', { facts: ['restricted'] })] }),
    ];
    expect(buildReportModel(resultOf(models)).actions[0]?.rights[0]).toEqual({ actor: 'merchandiser', grant: 'allowed', reason: null });
  });

  it('concludes no refusal from a code that says nothing of rights: 400, 404, 409, 5xx', () => {
    for (const code of ['400', '404', '409', '503']) {
      const model = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: [code] })]));
      expect(model.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'inconclusive', reason: null });
    }
  });

  it('keeps a refusal when a 403 sits next to an inconclusive code', () => {
    const models = [
      scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['404'] }),
      scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['403'], line: 2 }),
    ];
    expect(buildReportModel(resultOf(models)).actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: null });
  });

  it('concludes unknown when no code is observed', () => {
    const model = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Lister'], outcomes: [] })]));
    expect(model.actions[0]?.rights[0]?.grant).toBe('unknown');
  });

  it('concludes refused on role grounds when the 403 comes under an explicit ActorHasRoles', () => {
    const model = buildReportModel(
      resultOf([
        scenario({
          actors: ['customer'],
          actions: ['Commenter'],
          outcomes: ['403'],
          actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })],
        }),
      ]),
    );
    expect(model.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: 'role' });
  });

  // The explicit Given is the only signal of a role refusal.
  it('does not conclude a role refusal for a 403 under the default role alone', () => {
    const model = buildReportModel(
      resultOf([
        scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['403'], actorSettings: [actorSetting('customer', { roles: ['account'] })] }),
      ]),
    );
    expect(model.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: null });
  });
});

describe('buildReportModel — authorisation contexts', () => {
  it('classes a 5xx and a 400 as inconclusive, never as refusals', () => {
    const model = buildReportModel(
      resultOf([scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['400', '503'], actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })] })]),
    );
    expect(model.actions[0]?.contexts[0]?.outcomes).toEqual([
      { code: '400', grant: 'inconclusive', reason: null },
      { code: '503', grant: 'inconclusive', reason: null },
    ]);
  });

  it('grounds a 401 on authentication in the contexts', () => {
    const model = buildReportModel(resultOf([scenario({ actors: ['visitor'], actions: ['Commenter'], outcomes: ['401'], actorSettings: [actorSetting('visitor', { roles: ['none'], rolesExplicit: true })] })]));
    expect(model.actions[0]?.contexts[0]?.outcomes).toEqual([{ code: '401', grant: 'refused', reason: 'auth' }]);
  });

  it('lists the observed contexts and their codes, the explicit one grounded "role"', () => {
    const models = [
      scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['200'], actorSettings: [actorSetting('customer', { roles: ['account'] })] }),
      scenario({
        actors: ['customer'],
        actions: ['Commenter'],
        outcomes: ['403'],
        actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })],
      }),
    ];

    expect(buildReportModel(resultOf(models)).actions[0]?.contexts).toEqual([
      {
        actor: 'customer',
        roles: ['account'],
        access: [],
        resourceScope: [],
        rolesExplicit: false,
        scopeExplicit: false,
        outcomes: [{ code: '200', grant: 'allowed', reason: null }],
        scenarios: 1,
      },
      {
        actor: 'customer',
        roles: ['emailUnconfirmed'],
        access: [],
        resourceScope: [],
        rolesExplicit: true,
        scopeExplicit: false,
        outcomes: [{ code: '403', grant: 'refused', reason: 'role' }],
        scenarios: 1,
      },
    ]);
  });

  it('deduces "scope" from a 403 under an explicit scope that never succeeds', () => {
    const model = buildReportModel(
      resultOf([
        scenario({
          actors: ['customer'],
          actions: ['Commenter'],
          outcomes: ['403'],
          resourceScope: ['another-customer'],
          resourceScopeExplicit: true,
        }),
      ]),
    );

    expect(model.actions[0]?.contexts).toEqual([
      {
        actor: 'customer',
        roles: [],
        access: [],
        resourceScope: ['another-customer'],
        rolesExplicit: false,
        scopeExplicit: true,
        outcomes: [{ code: '403', grant: 'refused', reason: 'scope' }],
        scenarios: 1,
      },
    ]);
  });

  it('does not decide when role and scope are both explicit', () => {
    const model = buildReportModel(
      resultOf([
        scenario({
          actors: ['customer'],
          actions: ['Commenter'],
          outcomes: ['403'],
          actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })],
          resourceScope: ['another-customer'],
          resourceScopeExplicit: true,
        }),
      ]),
    );

    expect(model.actions[0]?.contexts[0]?.outcomes).toEqual([
      { code: '403', grant: 'refused', reason: null },
    ]);
  });

  it('keeps the context as one set: two roles together make a single row', () => {
    const model = buildReportModel(
      resultOf([
        scenario({
          actors: ['staff'],
          actions: ['Publier'],
          outcomes: ['200'],
          actorSettings: [actorSetting('staff', { roles: ['support', 'warehouse'], rolesExplicit: true })],
        }),
      ]),
    );

    expect(model.actions[0]?.contexts).toEqual([
      {
        actor: 'staff',
        roles: ['support', 'warehouse'],
        access: [],
        resourceScope: [],
        rolesExplicit: true,
        scopeExplicit: false,
        outcomes: [{ code: '200', grant: 'allowed', reason: null }],
        scenarios: 1,
      },
    ]);
  });

  it('gives no ground when the context succeeds too (200 and 403)', () => {
    const models = [
      scenario({
        actors: ['customer'],
        actions: ['Enregistrer'],
        outcomes: ['200'],
        actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })],
      }),
      scenario({
        actors: ['customer'],
        actions: ['Enregistrer'],
        outcomes: ['403'],
        actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })],
      }),
    ];

    expect(buildReportModel(resultOf(models)).actions[0]?.contexts).toEqual([
      {
        actor: 'customer',
        roles: ['emailUnconfirmed'],
        access: [],
        resourceScope: [],
        rolesExplicit: true,
        scopeExplicit: false,
        outcomes: [
          { code: '200', grant: 'allowed', reason: null },
          { code: '403', grant: 'refused', reason: null },
        ],
        scenarios: 2,
      },
    ]);
  });

  it('keeps the context of an actor whose roles a scenario withdrew, its refusal grounded "role"', () => {
    const models = [
      scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['200'], actorSettings: [actorSetting('customer', { roles: ['merchandiser'], rolesExplicit: true })] }),
      scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['403'], actorSettings: [actorSetting('customer', { roles: [], rolesExplicit: true })] }),
    ];

    const contexts = buildReportModel(resultOf(models)).actions[0]?.contexts.map(({ roles, rolesExplicit, outcomes }) => ({ roles, rolesExplicit, outcomes }));

    expect(contexts).toHaveLength(2);
    expect(contexts).toContainEqual({ roles: ['merchandiser'], rolesExplicit: true, outcomes: [{ code: '200', grant: 'allowed', reason: null }] });
    expect(contexts).toContainEqual({ roles: [], rolesExplicit: true, outcomes: [{ code: '403', grant: 'refused', reason: 'role' }] });
  });

  it('gives each type of actor its own context, so that a role one type is refused under keeps its reason', () => {
    const models = [
      scenario({ actors: ['client'], actions: ['Commenter'], outcomes: ['200'], actorSettings: [actorSetting('client', { roles: ['reader'], rolesExplicit: true })] }),
      scenario({ scenario: 'refused partner', line: 2, actors: ['partner'], actions: ['Commenter'], outcomes: ['403'], actorSettings: [actorSetting('partner', { roles: ['reader'], rolesExplicit: true })] }),
    ];

    expect(buildReportModel(resultOf(models)).actions[0]?.contexts.map(({ actor, roles, outcomes }) => ({ actor, roles, outcomes }))).toEqual([
      { actor: 'client', roles: ['reader'], outcomes: [{ code: '200', grant: 'allowed', reason: null }] },
      { actor: 'partner', roles: ['reader'], outcomes: [{ code: '403', grant: 'refused', reason: 'role' }] },
    ]);
  });

  it('orders the contexts by type of actor first, then by role', () => {
    const models = [
      scenario({ actors: ['zed'], actions: ['Commenter'], outcomes: ['200'], actorSettings: [actorSetting('zed', { roles: ['a'], rolesExplicit: true })] }),
      scenario({ scenario: 'amy', line: 2, actors: ['amy'], actions: ['Commenter'], outcomes: ['200'], actorSettings: [actorSetting('amy', { roles: ['z'], rolesExplicit: true })] }),
    ];

    expect(buildReportModel(resultOf(models)).actions[0]?.contexts.map((context) => context.actor)).toEqual(['amy', 'zed']);
  });

  it('opens no context for an action no role or scope concerns', () => {
    const model = buildReportModel(
      resultOf([scenario({ actors: ['customer'], actions: ['Lister'], outcomes: ['200'] })]),
    );

    expect(model.actions[0]?.contexts).toEqual([]);
  });
});

describe('buildReportModel — coverage checklist', () => {
  const casesOf = (models: ScenarioModel[]) => {
    const entry = buildReportModel(resultOf(models)).actions[0]!;
    return Object.fromEntries(entry.cases.map((c) => [c.kind, c]));
  };

  it('always shows the four expected cases, Untested when not covered, and no malformed request', () => {
    const cases = casesOf([scenario({ actors: ['customer'], actions: ['Offrir'], outcomes: ['204'] })]);
    expect(Object.keys(cases)).toEqual(['nominal', 'unauthenticated', 'forbidden', 'notFound']);
    for (const kind of ['nominal', 'unauthenticated', 'forbidden', 'notFound']) {
      expect(cases[kind]?.expected).toBe(true);
    }
    expect(cases['nominal']).toMatchObject({ covered: true, outcomes: ['204'] });
    expect(cases['unauthenticated']).toMatchObject({ covered: false, scenarios: 0 });
  });

  it('covers each case by the observed code, across several scenarios', () => {
    const share = [
      scenario({ actors: ['customer'], actions: ['Offrir'], outcomes: ['204'] }),
      scenario({ actors: ['customer'], actions: ['Offrir'], outcomes: ['400'] }),
      scenario({ actors: ['customer'], actions: ['Offrir'], outcomes: ['404'] }),
      scenario({ actors: ['customer'], actions: ['Offrir'], outcomes: ['502'] }),
    ];
    const cases = casesOf(share);
    expect(cases['nominal']?.covered).toBe(true);
    expect(cases['badRequest']).toMatchObject({ expected: false, covered: true, outcomes: ['400'] });
    expect(cases['notFound']?.covered).toBe(true);
    expect(cases['unauthenticated']?.covered).toBe(false);
    // 502 is not in the checklist: present only because observed, as a server error.
    expect(cases['serverError']).toMatchObject({ expected: false, covered: true, outcomes: ['502'] });
  });

  it('carries the established state into the covered case', () => {
    const cases = casesOf([
      scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['403'], actorSettings: [actorSetting('customer', { facts: ['restricted'] })] }),
    ]);
    expect(cases['forbidden']).toMatchObject({ covered: true, facts: ['restricted'] });
  });

  it('carries into the case the facts and the authentication of the actor who plays the use case, never those of another actor of the scenario', () => {
    const cases = casesOf([
      scenario({
        actors: ['customer', 'merchant'],
        actions: ['Commenter'],
        outcomes: ['403'],
        performances: [{ actor: 'customer', action: 'Commenter' }],
        actorSettings: [actorSetting('customer', { facts: ['restricted'] }), actorSetting('merchant', { facts: ['on holiday'], authentications: ['no credentials'] })],
      }),
    ]);
    expect(cases['forbidden']).toMatchObject({ covered: true, facts: ['restricted'], authentications: [] });
  });

  // An actor of the Background who plays another use case sets nothing on this one's case: a merchant logged out to open
  // the shop does not make the comment of a logged-in customer an unauthenticated case.
  it('carries into the case nothing of an actor who plays another use case in the same scenario', () => {
    const cases = casesOf([
      scenario({
        actors: ['customer', 'merchant'],
        actions: ['Commenter'],
        outcomes: ['403'],
        performances: [{ actor: 'customer', action: 'Commenter' }, { actor: 'merchant', action: 'Ouvrir la boutique' }],
        actorSettings: [actorSetting('customer', { facts: ['restricted'] }), actorSetting('merchant', { facts: ['on holiday'], authentications: ['no credentials'] })],
      }),
    ]);
    expect(cases['forbidden']).toMatchObject({ covered: true, facts: ['restricted'], authentications: [] });
  });

  // Two codes of one kind in a scenario are one tested case, so the case counts the scenario once.
  it('counts a scenario once on a case two of its codes fall under', () => {
    const cases = casesOf([scenario({ actors: ['customer'], actions: ['Offrir'], outcomes: ['200', '204'] })]);
    expect(cases['nominal']).toMatchObject({ covered: true, scenarios: 1 });
  });

  it('carries no fact nor authentication into the case of a use case an event triggers, which no actor plays', () => {
    const cases = casesOf([
      scenario({ actors: ['customer'], actions: ['Commenter'], outcomes: ['200'] }),
      scenario({
        actors: ['customer'],
        actions: ['Commenter'],
        outcomes: ['403'],
        performances: [],
        triggered: ['Commenter'],
        events: ['comment.requested'],
        actorSettings: [actorSetting('customer', { facts: ['restricted'], authentications: ['no credentials'] })],
      }),
    ]);
    expect(cases['forbidden']).toMatchObject({ covered: true, facts: [], authentications: [] });
  });

  it('carries the authentication variation into the 401 case, apart from states such as "restricted"', () => {
    const cases = casesOf([
      scenario({
        actors: ['reminder'],
        actions: ['Envoyer les rappels'],
        outcomes: ['401'],
        actorSettings: [actorSetting('reminder', { authentications: ['no credentials'] })],
      }),
    ]);
    expect(cases['unauthenticated']).toMatchObject({
      covered: true,
      authentications: ['no credentials'],
      facts: [],
    });
  });
});

describe('buildReportModel — dependencies of the action', () => {
  describe('whose failure a scenario puts down', () => {
    const answered = scenario({
      actors: ['customer'],
      actions: ['Démarrer'],
      outcomes: ['200'],
      dependencies: [
        { name: 'carrier.findParcel', system: 'carrier', failing: false },
        { name: 'profiles.addAddress', system: 'address-book', failing: false },
      ],
    });
    const down = scenario({
      line: 9,
      actors: ['customer'],
      actions: ['Démarrer'],
      outcomes: ['404'],
      dependencies: [{ name: 'profiles.readCustomer', system: 'address-book', failing: true, key: 'customer-profiles:readCustomer' }],
    });
    const runOf = (model: ScenarioModel, uncalledStubs: string[] = []): ScenarioRun => ({
      feature: model.feature,
      scenario: model.scenario,
      line: model.line,
      status: 'passed',
      durationMs: 1,
      uncalledStubs,
      ...(uncalledStubs.length === 0 ? { consumedQueries: model.dependencies.flatMap((dependency) => (dependency.key === undefined ? [] : [{ system: dependency.key, change: { kind: 'entries' as const, count: 1 }, samples: [] }])) } : {}),
    });
    const dependenciesOf = (runs?: ScenarioRun[]) => buildReportModel(resultOf([answered, down]), { runs }).actions[0]!.dependencies;

    it('groups them per system, failure tested as soon as one scenario met it', () => {
      expect(dependenciesOf([runOf(answered), runOf(down)])).toEqual([
        { system: 'address-book', family: 'partner', failureTested: true, ops: ['profiles.addAddress', 'profiles.readCustomer'] },
        { system: 'carrier', family: 'partner', failureTested: false, ops: ['carrier.findParcel'] },
      ]);
    });

    it('leaves the failure untested when the act never met it, or when no run tells (d27)', () => {
      const failureTestedOf = (runs?: ScenarioRun[]) => dependenciesOf(runs).find((dependency) => dependency.system === 'address-book')?.failureTested;

      expect(failureTestedOf([runOf(answered), runOf(down, ['customer-profiles:readCustomer'])])).toBe(false);
      expect(failureTestedOf()).toBe(false);
    });

    it('says a failure posed and untested missed when the act never met it, unverified when no run tells (d27)', () => {
      const posedOf = (runs?: ScenarioRun[]) => dependenciesOf(runs).find((dependency) => dependency.system === 'address-book')?.failurePosed;

      expect(posedOf([runOf(answered), runOf(down, ['customer-profiles:readCustomer'])])).toBe('missed');
      expect(posedOf()).toBe('unverified');
      expect(posedOf([runOf(answered), runOf(down)])).toBeUndefined();
    });
  });

  it('says the role of each system over the action, read somewhere and written elsewhere being both', () => {
    const models = [
      scenario({
        actors: ['customer'],
        actions: ['Place an order'],
        outcomes: ['201'],
        dependencies: [
          { name: 'catalog.readProduct', system: 'catalog', failing: false, role: 'read' },
          { name: 'stock.reserve', system: 'stock', failing: false, role: 'written' },
          { name: 'legacyStub', system: 'legacy', failing: false },
        ],
      }),
      scenario({
        actors: ['customer'],
        actions: ['Place an order'],
        outcomes: ['201'],
        dependencies: [{ name: 'stock.release', system: 'stock', failing: false, role: 'read' }],
      }),
    ];
    const roles = buildReportModel(resultOf(models)).actions[0]!.dependencies.map((dependency) => [dependency.system, dependency.role]);

    expect(roles).toEqual([
      ['catalog', 'read'],
      ['legacy', undefined],
      ['stock', 'read-written'],
    ]);
  });

  // The customers service stubbed by caution, never called by the order history authentication.
  it('drops a partner the journal of the act shows never called, and keeps it when nothing was run', () => {
    const listing = scenario({
      actors: ['customer'],
      actions: ['List the order history'],
      outcomes: ['200'],
      dependencies: [
        { name: 'sessions.me', system: 'customers:directory', failing: false, key: 'customers:directory:me' },
        { name: 'customers.findCustomersByEmail', system: 'shop:directory', failing: false, key: 'shop:directory:findCustomersByEmail' },
      ],
    });
    const run: ScenarioRun = {
      feature: listing.feature,
      scenario: listing.scenario,
      line: listing.line,
      status: 'passed',
      durationMs: 1,
      outboundCalls: [{ operation: 'customers:directory:me', count: 1 }],
    };
    const systemsOf = (runs?: ScenarioRun[]) =>
      buildReportModel(resultOf([listing]), { runs }).actions[0]!.dependencies.map((dep) => dep.system);

    expect(systemsOf([run])).toEqual(['customers:directory']);
    expect(systemsOf()).toEqual(['customers:directory', 'shop:directory']);
  });

  // The customers service stayed a dependency because another of its queries was called.
  it('judges an uncalled stub by its operation, not by its partner', () => {
    const opening = scenario({
      actors: ['customer'],
      actions: ['Open'],
      outcomes: ['200'],
      dependencies: [
        { name: 'customers.userById', system: 'shop:directory', failing: false, key: 'shop:directory:userById' },
        { name: 'customers.customersByEmail', system: 'shop:directory', failing: false, key: 'shop:directory:customersByEmail' },
      ],
    });
    const run: ScenarioRun = {
      feature: opening.feature,
      scenario: opening.scenario,
      line: opening.line,
      status: 'passed',
      durationMs: 1,
      outboundCalls: [{ operation: 'shop:directory:userById', count: 1 }],
    };

    const deps = buildReportModel(resultOf([opening]), { runs: [run] }).actions[0]!.dependencies;

    expect(deps.map((dep) => dep.ops)).toEqual([['customers.userById']]);
  });

  it('keeps a stub whose run journaled no call of its act, as when the run stopped before it', () => {
    const opening = scenario({
      actors: ['customer'],
      actions: ['Open'],
      outcomes: ['200'],
      dependencies: [{ name: 'customers.customersByEmail', system: 'shop:directory', failing: false, key: 'shop:directory:customersByEmail' }],
    });
    const run: ScenarioRun = { feature: opening.feature, scenario: opening.scenario, line: opening.line, status: 'passed', durationMs: 1 };

    const deps = buildReportModel(resultOf([opening]), { runs: [run] }).actions[0]!.dependencies;

    expect(deps.map((dep) => dep.system)).toEqual(['shop:directory']);
  });

  it('keeps a partner the analysis left unresolved, whose runtime name cannot be matched', () => {
    const adding = scenario({
      actors: ['customer'],
      actions: ['Add a warehouse'],
      outcomes: ['200'],
      dependencies: [{ name: 'addressBook.findOrdersOfWarehouses', system: 'addressBook', failing: false }],
    });
    const run: ScenarioRun = {
      feature: adding.feature,
      scenario: adding.scenario,
      line: adding.line,
      status: 'passed',
      durationMs: 1,
      consumedQueries: [{ system: 'customers:orders:findOrdersOfWarehouses', change: { kind: 'entries', count: 1 }, samples: [] }],
      outboundCalls: [{ operation: 'customers:orders:findOrdersOfWarehouses', count: 1 }],
    };

    expect(buildReportModel(resultOf([adding]), { runs: [run] }).actions[0]!.dependencies).toHaveLength(1);
  });

  it('keeps a failing stub the run never called: its failure is what the scenario tests', () => {
    const down = scenario({
      actors: ['customer'],
      actions: ['Add a warehouse'],
      outcomes: ['503'],
      dependencies: [{ name: 'addressBook.find', system: 'customers:addresses', failing: true }],
    });
    const run: ScenarioRun = { feature: down.feature, scenario: down.scenario, line: down.line, status: 'passed', durationMs: 1 };

    expect(buildReportModel(resultOf([down]), { runs: [run] }).actions[0]!.dependencies).toHaveLength(1);
  });

  it('leaves the dependencies empty for an action that mocks none', () => {
    const deps = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Lire'], outcomes: ['200'] })]))
      .actions[0]!.dependencies;
    expect(deps).toEqual([]);
  });
});

describe('buildReportModel — naming and domain', () => {
  it('links the action description to its constant', () => {
    const result = resultOf(
      [scenario({ actors: ['customer'], actions: ['Ouvrir une session'] })],
      [{ name: 'openSession', description: 'Ouvrir une session', routes: [] }],
    );
    expect(buildReportModel(result).actions[0]?.constant).toBe('openSession');
  });

  it('keeps a request no use case declares out of the use cases, and counts it apart (d09)', () => {
    const model = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['POST /v1/stock-alerts/:id'] })]));
    expect(model.actions).toEqual([]);
    expect(model.rawRequests).toEqual([{ route: 'POST /v1/stock-alerts/:id', calls: ['POST /v1/stock-alerts/:id'], scenarios: 1 }]);
    expect(model.corpus.unnamedActions).toBe(1);
  });

  it('groups the requests no use case declares under the route of the inventory they call (d09)', () => {
    const model = buildReportModel(resultOf(
        [
          scenario({ scenario: 'starts a call', line: 3, actors: ['customer'], actions: ['POST /v1/calls/shipment-start'] }),
          scenario({ scenario: 'invites the owners', line: 9, actors: ['customer'], actions: ['POST /v1/calls/shipment-owners'] }),
          scenario({ scenario: 'opens a session', line: 15, actors: ['customer'], actions: ['Ouvrir une session'] }),
        ],
        [{ name: 'openSession', description: 'Ouvrir une session', routes: [] }],
      ), { http: { routes: [{ method: 'POST', path: '/v1/calls/:shipmentId' }, { method: 'GET', path: '/v1/calls' }] } });

    expect(model.actions.map((action) => action.name)).toEqual(['Ouvrir une session']);
    expect(model.rawRequests).toEqual([{ route: 'POST /v1/calls/:shipmentId', calls: ['POST /v1/calls/shipment-owners', 'POST /v1/calls/shipment-start'], scenarios: 2 }]);
    expect(model.corpus.unnamedActions).toBe(1);
  });

  it('counts as use cases the declared ones only, not the actions a classic When suggests', () => {
    const model = buildReportModel(resultOf(
      [scenario({ actors: ['customer'], actions: ['Ouvrir une session'] }), scenario({ actors: ['customer'], actions: ['POST /v1/stock-alerts/:id'] })],
      [{ name: 'openSession', description: 'Ouvrir une session', routes: [] }],
    ));

    expect(model.corpus.useCases).toBe(1);
  });

  it('gives a scenario the first folder under features/ as its domain', () => {
    const model = buildReportModel(resultOf([
      scenario({ feature: 'test/integration/features/shipping/sub/a.feature', actors: ['customer'], actions: ['Démarrer'] }),
    ]));
    expect(model.scenarios[0]?.domain).toBe('shipping');
  });

  it('keeps the domain of a flat features/ when the project chooses another name to be shown under', () => {
    const model = buildReportModel(resultOf([scenario({ feature: 'features/cancel-order.feature', actors: ['customer'], actions: ['Cancel'] })]), { project: '@shop/orders', shownName: 'Commandes' });

    expect(model.project).toBe('Commandes');
    expect(model.scenarios[0]?.domain).toBe('orders');
  });

  it('puts every scenario of a flat features/ in one domain named after the project, and says it is flat', () => {
    const model = buildReportModel(resultOf([scenario({ feature: 'features/cancel-order.feature', actors: ['customer'], actions: ['Cancel'] })]), { project: '@shop/orders' });
    expect(model.scenarios[0]?.domain).toBe('orders');
    expect(model.featureDomains.flat).toBe(true);
  });

  it('names every domain of features/, those no use case serves yet included', () => {
    const model = buildReportModel(
      resultOf([
        scenario({ feature: 'features/ordering/cancel.feature', actors: ['customer'], actions: ['Cancel'] }),
        scenario({ feature: 'features/billing/pay.feature', actors: ['customer'] }),
      ]),
    );
    expect(model.featureDomains.names).toEqual(['billing', 'ordering']);
  });
});

describe('buildReportModel — outbound effects', () => {
  it('attributes the effects of a single-act scenario', () => {
    const model = buildReportModel(resultOf([
      scenario({ actors: ['customer'], actions: ['Démarrer'], outcomes: ['200'], writes: [profiles] }),
    ]));
    expect(model.actions[0]?.effects).toEqual([{ ...profiles, generic: false }]);
  });

  it('marks generic the effect matching the family declaration, typed otherwise', () => {
    const families = [{ variable: 'mailbox', system: 'mail:outbox', family: 'mail', label: 'Mail', icon: '✉️', outbound: true }];
    const generic: OutboundEffect = { system: 'mail:outbox', label: 'Mail', family: 'mail', icon: '✉️' };
    const type: OutboundEffect = { system: 'mail:outbox', label: 'Send a shipment-report mail', family: 'mail', icon: '✉️' };
    const model = buildReportModel({ ...resultOf([scenario({ actors: ['customer'], actions: ['Envoyer'], writes: [generic, type] })]), families: families });
    const flags = Object.fromEntries(model.actions[0]!.effects.map((e) => [e.label, e.generic]));
    expect(flags).toEqual({ 'Mail': true, 'Send a shipment-report mail': false });
  });

  it('counts as ambiguous a write no single act holds', () => {
    const model = buildReportModel(resultOf([
      scenario({ actors: ['customer'], actions: ['A', 'B'], writes: [profiles] }),
    ]));
    expect(model.ambiguousWrites).toBe(1);
  });
});

describe('buildReportModel — coverage per system', () => {
  const families: SystemFamily[] = [
    { variable: 'mailbox', system: 'mail:outbox', family: 'mail', label: 'Mail', icon: '✉️', outbound: true },
    { variable: 'events', system: 'events', family: 'event', label: 'Event', icon: '📨', outbound: true },
    { variable: 'db', system: 'db:order', family: 'database', label: 'Base', icon: '🗄️', outbound: false },
  ];

  it('marks observed a system written at least once, silent a declared family never written', () => {
    const model = buildReportModel({ ...resultOf([scenario({ actors: ['customer'], actions: ['Démarrer'], writes: [profiles] })]), families: families });
    expect(model.systems).toEqual([
      { name: 'address-book', family: 'partner', observed: true },
      { name: 'events', family: 'event', observed: false },
      { name: 'mail:outbox', family: 'mail', observed: false },
    ]);
  });

  it('keeps the systems that hold a state apart, with the family each declares: a database is no outbound write', () => {
    const model = buildReportModel({ ...resultOf([]), families: families });
    expect(model.systems.some((s) => s.name === 'db:order')).toBe(false);
    expect(model.stateSystems).toEqual([{ name: 'db:order', family: 'database' }]);
  });
});

describe('buildReportModel — corpus health', () => {
  it('counts the scenarios without actor or action as outside the model', () => {
    const models = [
      scenario({ actors: ['customer'], actions: ['Lire'], outcomes: ['200'] }),
      scenario({ actors: [], actions: [] }),
    ];
    const health = buildReportModel(resultOf(models, [], 5)).corpus;
    expect(health).toMatchObject({ features: 5, scenarios: 2, actions: 1, scenariosWithoutModel: 1 });
  });

  // What an inherited scenario calls is invisible to the analysis, the report says how many there are.
  it('counts the scenarios that keep a step no semantic phrase plays', () => {
    const models = [
      scenario({ actors: ['customer'], actions: ['Lire'], steps: 3, semanticSteps: 3 }),
      scenario({ actors: [], actions: [], steps: 4, semanticSteps: 1 }),
      scenario({ actors: [], actions: [], steps: 2, semanticSteps: 0 }),
    ];
    expect(buildReportModel(resultOf(models)).corpus.inheritedScenarios).toBe(2);
  });
});

describe('buildReportModel — the domain of a use case is its folder of semantics/domains/, one of features/', () => {
  it('keeps the folder of a use case that features/ has too', () => {
    const models = [scenario({ feature: 'features/order/x.feature', actors: ['customer'], actions: ['Read an order'], outcomes: ['200'] })];
    const actions = [{ name: 'readOrder', description: 'Read an order', routes: [], domain: 'order' }];

    expect(buildReportModel(resultOf(models, actions)).actions[0]?.domain).toBe('order');
  });

  it('puts a use case whose folder features/ has not with the transverse ones: no domain without scenarios', () => {
    const models = [scenario({ feature: 'features/order/x.feature', actors: ['customer'], actions: ['Request a support access'], outcomes: ['200'] })];
    const actions = [{ name: 'addressRequest', description: 'Request a support access', routes: [], domain: 'support' }];

    expect(buildReportModel(resultOf(models, actions)).actions[0]?.domain).toBe('—');
  });

  it('no longer guesses the domain of a use case outside semantics/domains/ from the scenarios that play it', () => {
    const models = [scenario({ feature: 'features/order/x.feature', actors: ['customer'], actions: ['Read an order'], outcomes: ['200'] })];
    const actions = [{ name: 'readOrder', description: 'Read an order', routes: [] }];

    expect(buildReportModel(resultOf(models, actions)).actions[0]?.domain).toBe('—');
  });

  it('carries the folders of semantics/domains/ that features/ has not, for the banner', () => {
    const orphanDomains = [{ domain: 'housekeeping', directory: 'semantics/domains/housekeeping' }];
    const result = { ...resultOf([scenario({ feature: 'features/order/x.feature' })]), orphanDomains } as unknown as CheckResult;

    expect(buildReportModel(result).featureDomains.orphans).toEqual(orphanDomains);
  });
});

const nothingIsDone = { gherkin: [{ text: 'nothing is mailed', role: 'outcome', semantic: true, systems: [{ key: 'mail:outbox', family: 'mail', absent: true }] }] } as unknown as Partial<ScenarioModel>;

function verifyingItsWrites(model: Partial<ScenarioModel>): NonNullable<ScenarioModel['gherkin']> {
  return (model.writes ?? []).map((write) => ({ text: `${write.label} is done`, role: 'outcome' as const, semantic: true, systems: [{ key: write.system, family: write.family, reading: 'change' as const }] }));
}

describe('buildReportModel — coverage checklist of the use case of an event', () => {
  // Each declared event triggers a use case of the same name: the checklist is the use case's.
  const withEvents = (models: ScenarioModel[], events: { id: string; topic: string; domain?: string; producer?: string }[]): CheckResult =>
    ({
      models,
      actions: events.map((e) => ({ name: e.id, description: e.id, routes: [], message: e.id })),
      featureFiles: 0,
      stepFiles: 0,
      events: events.map((e) => ({ name: e.id, ...e })),
    }) as unknown as CheckResult;

  // A reaction that writes verifies its write by a Then: the case of an event scenario is read on its Thens.
  const received = (over: Partial<ScenarioModel>): ScenarioModel =>
    scenario({ events: ['productListed'], actions: ['productListed'], triggered: ['productListed'], ...over, gherkin: [...(over.gherkin ?? []), ...verifyingItsWrites(over)] });
  // What a reaction reads is its use case's only when a Then checks that system.
  const checkedByAThen = (key: string) => ({ gherkin: [{ text: 'the partner holds it', role: 'outcome', semantic: true, systems: [{ key }] }] }) as unknown as Partial<ScenarioModel>;

  const eventCasesIn = (report: ReturnType<typeof buildReportModel>, id: string) =>
    Object.fromEntries((report.actions.find((a) => a.name === id)?.eventCases ?? []).map((c) => [c.kind, c]));
  const casesOf = (id: string, result: CheckResult) => eventCasesIn(buildReportModel(result), id);

  it('classes each received scenario in its case and marks the case covered, against a run an input down only once the act met it (d27)', () => {
    const inputDown = received({ line: 9, dependencies: [{ name: 'q', system: 'db', failing: true, key: 'db:q' }], ...checkedByAThen('db:q') });
    const result = withEvents(
      [received({ writes: [profiles] }), inputDown, received({ line: 17, ...nothingIsDone })],
      [{ id: 'productListed', topic: 'product.topic', domain: 'product' }],
    );
    const runOf = (uncalledStubs: string[]): ScenarioRun => ({
      feature: inputDown.feature,
      scenario: inputDown.scenario,
      line: inputDown.line,
      status: 'passed',
      durationMs: 1,
      uncalledStubs,
      ...(uncalledStubs.length === 0 ? { consumedQueries: [{ system: 'db:q', change: { kind: 'entries' as const, count: 1 }, samples: [] }] } : {}),
    });
    const inputDownAgainst = (run: ScenarioRun) => eventCasesIn(buildReportModel(result, { runs: [run] }), 'productListed')['inputDown'];
    const cases = casesOf('productListed', result);

    expect(cases['nominal']).toMatchObject({ expected: true, covered: true, scenarios: 1 });
    expect(cases['inputDown']).toMatchObject({ expected: true, covered: true, scenarios: 1 });
    expect(cases['ignored']).toMatchObject({ expected: false, covered: true, scenarios: 1 });
    expect(inputDownAgainst(runOf([]))).toMatchObject({ covered: true, scenarios: 1, proof: 'proven' });
    // An outage the run never met plays no case: the scenario leaves the checklist, d27 signalling it apart.
    expect(inputDownAgainst(runOf(['db:q']))).toMatchObject({ covered: false, scenarios: 0 });
  });

  it('leaves an expected case uncovered when no scenario establishes it', () => {
    const result = withEvents(
      [received({ writes: [profiles], dependencies: [{ name: 'customers.readAddress', system: 'customers', failing: false, family: 'partner' }], ...checkedByAThen('customers') })],
      [{ id: 'productListed', topic: 't', domain: 'product' }],
    );
    const cases = casesOf('productListed', result);
    expect(cases['nominal']!.covered).toBe(true);
    expect(cases['inputDown']).toMatchObject({ expected: true, covered: false, scenarios: 0 });
    expect(cases['ignored']).toBeUndefined();
  });

  it('expects the input down only of a reaction that depends on a partner', () => {
    const onlyItsOwnDatabase = withEvents(
      [received({ writes: [profiles], dependencies: [{ name: 'shipmentsDb', system: 'db:shipping', failing: false, family: 'database' }] })],
      [{ id: 'productListed', topic: 't', domain: 'product' }],
    );

    expect(casesOf('productListed', onlyItsOwnDatabase)['inputDown']).toBeUndefined();
  });

  // A stub the journal of the act shows never called is not a dependency, for a reaction as for an action.
  it('expects no input down of a reaction whose only partner stub was never called', () => {
    const cancelled = received({
      writes: [profiles],
      dependencies: [{ name: 'carrier.cancelLabel', system: 'carrier:labels', failing: false, family: 'partner', key: 'carrier:labels:cancelLabel' }],
      ...checkedByAThen('carrier:labels:cancelLabel'),
    });
    const result = withEvents([cancelled], [{ id: 'productListed', topic: 't', domain: 'product' }]);
    const run: ScenarioRun = {
      feature: cancelled.feature,
      scenario: cancelled.scenario,
      line: cancelled.line,
      status: 'passed',
      durationMs: 1,
      outboundCalls: [],
    };
    const inputDownOf = (runs?: ScenarioRun[]) =>
      eventCasesIn(buildReportModel(result, { runs }), 'productListed')['inputDown'];

    expect(inputDownOf([run])).toBeUndefined();
    expect(inputDownOf()).toMatchObject({ expected: true, covered: false });
  });

  // A scenario that opens a page then hears a push lends the page's partners to the act, not the reaction.
  describe('the partners of a reaction, when the run tells the act before the event', () => {
    const opensThenHears = received({
      writes: [profiles],
      dependencies: [{ name: 'orders.orderById', system: 'orders', failing: false, family: 'partner', key: 'orders:orderById' }],
      ...checkedByAThen('orders:orderById'),
    });
    const result = withEvents([opensThenHears], [{ id: 'productListed', topic: 't', domain: 'product' }]);
    const runOf = (stubsOfTheActBefore?: string[]): ScenarioRun => ({
      feature: opensThenHears.feature,
      scenario: opensThenHears.scenario,
      line: opensThenHears.line,
      status: 'passed',
      durationMs: 1,
      outboundCalls: [{ operation: 'orders:orderById', count: 1 }],
      ...(stubsOfTheActBefore === undefined ? {} : { stubsOfTheActBefore }),
    });
    const inputDownOf = (run: ScenarioRun) =>
      eventCasesIn(buildReportModel(result, { runs: [run] }), 'productListed')['inputDown'];

    it('owe no input down of a partner only the act before called', () => {
      expect(inputDownOf(runOf(['orders:orderById']))).toBeUndefined();
    });

    it('owe the input down of a partner the act before did not call', () => {
      expect(inputDownOf(runOf([]))).toMatchObject({ expected: true, covered: false });
    });

    it('stay the scenario’s partners for a run that does not tell', () => {
      expect(inputDownOf(runOf())).toMatchObject({ expected: true, covered: false });
    });

    // The list of dependencies follows the same rule as the checklist: one would otherwise ask for an outage the other owes not.
    const pushedToAnActor = received({ ...opensThenHears, actors: ['customer'] });
    const dependenciesOf = (run: ScenarioRun) =>
      buildReportModel(withEvents([pushedToAnActor], [{ id: 'productListed', topic: 't', domain: 'product' }]), { runs: [{ ...run, scenario: pushedToAnActor.scenario }] })
        .actions.find((action) => action.name === 'productListed')
        ?.dependencies.map((dependency) => dependency.system);

    it('leave out of the dependencies of a reaction a partner only the act before called', () => {
      expect(dependenciesOf(runOf(['orders:orderById']))).toEqual([]);
    });

    it('keep among the dependencies of a reaction a partner the act before did not call', () => {
      expect(dependenciesOf(runOf([]))).toEqual(['orders']);
    });
  });

  // A scenario neither played by an actor nor triggering its use case (its Givens alone) tells no partner of it.
  it('lists no dependency from a scenario with no actor that does not trigger the use case', () => {
    const givensAlone = scenario({ actions: ['productListed'], dependencies: [{ name: 'customers.readAddress', system: 'customers', failing: false, family: 'partner' }] });

    expect(buildReportModel(withEvents([givensAlone], [{ id: 'productListed', topic: 't', domain: 'product' }])).actions.find((action) => action.name === 'productListed')?.dependencies).toEqual([]);
  });

  // A message a back receives has no actor: the reaction still has the partners it calls, an outage only suggested when no
  // Then checks them, another handler of the event having perhaps read them.
  it('lists among the dependencies of a reaction with no actor the partner it calls, its outage suggested when no Then checks it', () => {
    const result = withEvents(
      [received({ writes: [profiles], dependencies: [{ name: 'customers.readAddress', system: 'customers', failing: false, family: 'partner' }] })],
      [{ id: 'productListed', topic: 't', domain: 'product' }],
    );

    expect(buildReportModel(result).actions.find((action) => action.name === 'productListed')?.dependencies).toEqual([
      expect.objectContaining({ system: 'customers', failureTested: false, failureSuggested: true }),
    ]);
    expect(casesOf('productListed', result)['inputDown']).toBeUndefined();
  });

  // The actor plays one use case, the event triggers another: the partners of the act stay its own.
  it('keeps the partner of the use case an actor plays, and leaves it out of the reaction the scenario then triggers', () => {
    const playsThenHears = scenario({
      actors: ['customer'],
      actions: ['Open the order', 'productListed'],
      triggered: ['productListed'],
      events: ['productListed'],
      dependencies: [{ name: 'orders.orderById', system: 'orders', failing: false, family: 'partner', key: 'orders:orderById' }],
    });
    const result = {
      models: [playsThenHears],
      actions: [
        { name: 'Open the order', description: 'Open the order', routes: [] },
        { name: 'productListed', description: 'productListed', routes: [], message: 'productListed' },
      ],
      featureFiles: 0,
      stepFiles: 0,
      events: [{ name: 'productListed', id: 'productListed', topic: 't' }],
    } as unknown as CheckResult;
    const run: ScenarioRun = { feature: playsThenHears.feature, scenario: playsThenHears.scenario, line: playsThenHears.line, status: 'passed', durationMs: 1, outboundCalls: [{ operation: 'orders:orderById', count: 1 }], stubsOfTheActBefore: ['orders:orderById'] };
    const systemsOf = (name: string) =>
      buildReportModel(result, { runs: [run] })
        .actions.find((action) => action.name === name)
        ?.dependencies.map((dependency) => dependency.system);

    expect(systemsOf('Open the order')).toEqual(['orders']);
    expect(systemsOf('productListed')).toEqual([]);
  });

  it('still shows its own database put down, out of the template', () => {
    const down = received({ dependencies: [{ name: 'shipmentsDb', system: 'db:shipping', failing: true, family: 'database', key: 'db:shipping:shipmentsDb' }] });
    const databaseDown = withEvents([down], [{ id: 'productListed', topic: 't', domain: 'product' }]);
    const met: ScenarioRun = {
      feature: down.feature,
      scenario: down.scenario,
      line: down.line,
      status: 'passed',
      durationMs: 1,
      consumedQueries: [{ system: 'db:shipping:shipmentsDb', change: { kind: 'entries', count: 1 }, samples: [] }],
    };

    expect(eventCasesIn(buildReportModel(databaseDown, { runs: [met] }), 'productListed')['inputDown']).toMatchObject({ expected: false, covered: true });
  });

  it('adds the event ignored or rejected only when a scenario verifies that nothing is done, outside the checklist', () => {
    const result = withEvents(
      [received(nothingIsDone)],
      [{ id: 'productListed', topic: 't', domain: 'product' }],
    );
    const cases = casesOf('productListed', result);
    expect(cases['ignored']).toMatchObject({ expected: false, covered: true, scenarios: 1 });
  });

  it('keeps the producer an event is declared by, and none for an event declared in an action', () => {
    const report = buildReportModel(withEvents([], [{ id: 'AccessRequested', topic: 'support', producer: 'customers' }, { id: 'Shortage', topic: 'stock' }]));

    expect(report.events.map((event) => [event.id, event.producer])).toEqual([['AccessRequested', 'customers'], ['Shortage', undefined]]);
  });

  it('keeps an event never received, with the checklist of its use case wholly uncovered', () => {
    const result = withEvents([], [{ id: 'orphan', topic: 't', domain: 'product' }]);
    const report = buildReportModel(result);
    expect(report.events.find((e) => e.id === 'orphan')!.covered).toBe(false);
    expect(Object.values(eventCasesIn(report, 'orphan')).filter((c) => c.expected).every((c) => !c.covered)).toBe(true);
  });
});

describe('buildReportModel — the cases of a use case an event triggers', () => {
  const orderConfirmed = { name: 'orderConfirmed', id: 'OrderConfirmed', topic: 'inventory', domain: 'notification', line: 1 };
  const mailConfirmation = { name: 'mailConfirmation', description: 'Mail the order confirmation', routes: [], message: 'orderConfirmed', domain: 'notification' };
  const prepareShipment = { name: 'prepareShipment', description: 'Prepare the shipment', routes: [], message: 'orderConfirmed', domain: 'shipping' };
  const withUseCases = (models: ScenarioModel[], actions: unknown[]): CheckResult =>
    ({ models, actions, featureFiles: 0, stepFiles: 0, events: [orderConfirmed] }) as unknown as CheckResult;
  const triggering = (useCase: string, over: Partial<ScenarioModel> = {}): ScenarioModel =>
    scenario({ scenario: `${useCase} ${over.line ?? 1}`, events: ['OrderConfirmed'], actions: [useCase], triggered: [useCase], ...over, gherkin: [...(over.gherkin ?? []), ...verifyingItsWrites(over)] });
  const eventCasesOf = (report: ReturnType<typeof buildReportModel>, useCase: string) =>
    Object.fromEntries((report.actions.find((action) => action.name === useCase)?.eventCases ?? []).map((c) => [c.kind, c]));

  it('gives each use case of an event its own checklist: one use case covered does not cover the other', () => {
    const report = buildReportModel(
      withUseCases(
        [
          triggering('Mail the order confirmation', {
            writes: [profiles],
            dependencies: [{ name: 'mail.send', system: 'mail', failing: false, family: 'partner' }],
            gherkin: [{ text: 'the confirmation is mailed', role: 'outcome', semantic: true, systems: [{ key: 'mail' }] }],
          } as unknown as Partial<ScenarioModel>),
        ],
        [mailConfirmation, prepareShipment],
      ),
    );

    expect(eventCasesOf(report, 'Mail the order confirmation')['nominal']).toMatchObject({ expected: true, covered: true, scenarios: 1 });
    expect(eventCasesOf(report, 'Mail the order confirmation')['inputDown']).toMatchObject({ expected: true, covered: false });
    expect(eventCasesOf(report, 'Prepare the shipment')['nominal']).toMatchObject({ expected: true, covered: false, scenarios: 0 });
  });

  it('lists a use case only a message triggers, never played, with no HTTP case', () => {
    const report = buildReportModel(withUseCases([], [prepareShipment]));
    const entry = report.actions.find((action) => action.name === 'Prepare the shipment');

    expect(entry).toMatchObject({ cases: [] });
    expect(entry?.eventCases?.filter((c) => c.expected).every((c) => !c.covered)).toBe(true);
  });

  // A front's scenario has an actor, who is no request: ten HTTP cases no request could ever cover.
  it('gives a use case only a message triggers no HTTP case, played in a scenario that has an actor', () => {
    const report = buildReportModel(withUseCases([triggering('Prepare the shipment', { actors: ['customer'], writes: [profiles] })], [prepareShipment]));

    expect(report.actions.find((action) => action.name === 'Prepare the shipment')?.cases).toEqual([]);
    expect(report.synthesis.score).toMatchObject({ coveredCases: 1, totalCases: 1 });
  });

  // Check refuses such a screen: a model read past that refusal owes every case rather than drop one unsaid.
  it('owes a use case of the screen whose entries declare different accesses every case, whatever the access of one entry', () => {
    const mixed = { name: 'cancelOrder', description: 'Cancel an order', routes: [], ui: { pages: ['OrderPage'], starts: [{ page: 'OrderPage', access: 'authenticated' }, { page: 'CartPage', access: 'public' }] } };
    const entry = buildReportModel(withUseCases([scenario({ actors: ['customer'], actions: ['Cancel an order'] })], [mixed])).actions.find((action) => action.name === 'Cancel an order');

    expect(entry?.uiCases?.map(({ kind }) => kind)).toEqual(['nominal', 'unauthenticated', 'forbidden']);
  });

  // A use case of the screen has no status code: its cases come from its own template, never the HTTP one.
  it('gives a use case of the screen its own cases and no HTTP case', () => {
    const cancelOrder = { name: 'cancelOrder', description: 'Cancel an order', routes: [], ui: { access: 'restricted', pages: ['OrderPage'] } };
    const report = buildReportModel(withUseCases([scenario({ actors: ['customer'], actions: ['Cancel an order'] })], [cancelOrder]));
    const entry = report.actions.find((action) => action.name === 'Cancel an order');

    expect(entry?.cases).toEqual([]);
    expect(entry?.uiCases?.map(({ kind, expected, written }) => [kind, expected, written])).toEqual([
      ['nominal', true, true],
      ['unauthenticated', true, false],
      ['forbidden', true, false],
    ]);
    expect(report.synthesis.score).toMatchObject({ totalCases: 3 });
  });

  it('tells a scenario of the screen the case its use case counts it under, never undetermined for want of a status code', () => {
    const cancelOrder = { name: 'cancelOrder', description: 'Cancel an order', routes: [], ui: { access: 'authenticated', pages: ['OrderPage'] } };
    const refused = scenario({ scenario: 'refused', line: 2, actors: ['customer'], actions: ['Cancel an order'], gherkin: [{ text: 'the customer cannot cancel it', role: 'outcome', semantic: true, operation: 'Result', expectsRefusal: true }] as never });
    const nominal = scenario({ scenario: 'nominal', line: 1, actors: ['customer'], actions: ['Cancel an order'] });
    const run: ScenarioRun = { feature: refused.feature, scenario: refused.scenario, line: refused.line, status: 'passed', durationMs: 1, refusal: { kind: 'forbidden' } };

    const report = buildReportModel(withUseCases([nominal, refused], [cancelOrder]), { runs: [run] });
    const casesOf = (key: string) => report.scenarios.find((entry) => entry.key === key)?.cases;

    expect(casesOf(refused.key)).toEqual(['forbidden']);
    expect(casesOf(nominal.key)).toEqual(['nominal']);
  });

  it('tells a scenario of the screen a refused sign-in, an API put down, and without a run an anonymous refusal, as its use case counts them', () => {
    const refusing = [{ text: 'they are refused', role: 'outcome', semantic: true, operation: 'Result', expectsRefusal: true }] as never;
    const signIn = { name: 'signIn', description: 'Sign in', routes: [], ui: { access: 'login', pages: ['SignInPage'] } };
    const cancelOrder = { name: 'cancelOrder', description: 'Cancel an order', routes: [], ui: { access: 'authenticated', pages: ['OrderPage'] } };
    const wrongPassword = scenario({ scenario: 'wrong password', line: 1, actors: ['customer'], actions: ['Sign in'], gherkin: refusing });
    const ordersDown = scenario({ scenario: 'orders down', line: 2, actors: ['customer'], actions: ['Cancel an order'], dependencies: [{ name: 'orders.cancel', system: 'orders', failing: true, family: 'partner' }] });
    const visitor = scenario({ scenario: 'visitor', line: 3, actors: ['visitor'], actions: ['Cancel an order'], gherkin: refusing });

    const report = buildReportModel({ ...withUseCases([wrongPassword, ordersDown, visitor], [signIn, cancelOrder]), actorKinds: { customer: 'human', visitor: 'anonymous' } } as CheckResult);
    const casesOf = (key: string) => report.scenarios.find((entry) => entry.key === key)?.cases;

    expect([casesOf(wrongPassword.key), casesOf(ordersDown.key), casesOf(visitor.key)]).toEqual([['credentialsRefused'], ['outage'], ['unauthenticated']]);
  });

  it('tells a scenario with an actor, an event triggers, no case at all when its Thens class it in none: never an undetermined HTTP one', () => {
    const onlyReadsAState = triggering('Mail the order confirmation', { actors: ['customer'], gherkin: [{ text: 'the order is confirmed', role: 'outcome', semantic: true, systems: [{ key: 'db:orders', family: 'database', mentioned: true, reading: 'state' }] }] });
    const report = buildReportModel(withUseCases([onlyReadsAState], [mailConfirmation]));

    expect(report.scenarios.find((entry) => entry.key === onlyReadsAState.key)?.cases).toEqual([]);
  });

  it('tells a scenario with an actor that plays only use cases a message triggers the event case its checklist counts, never an HTTP one', () => {
    const delivered = triggering('Mail the order confirmation', { actors: ['customer'], writes: [profiles] });
    const down = triggering('Mail the order confirmation', { line: 2, actors: ['customer'], dependencies: [{ name: 'mail.send', system: 'mail', failing: true, family: 'partner' }] });

    const report = buildReportModel(withUseCases([delivered, down], [mailConfirmation]));
    const casesOf = (key: string) => report.scenarios.find((entry) => entry.key === key)?.cases;

    expect(casesOf(delivered.key)).toEqual(['nominal']);
    expect(casesOf(down.key)).toEqual(['inputDown']);
  });

  it('lists a use case of the screen no scenario plays, its cases all to write', () => {
    const placeOrder = { name: 'placeOrder', description: 'Place an order', routes: [], ui: { access: 'public', pages: ['CartPage'] } };
    const report = buildReportModel(withUseCases([], [placeOrder]));

    expect(report.actions.find((action) => action.name === 'Place an order')?.uiCases).toEqual([
      { kind: 'nominal', expected: true, covered: false, written: false, scenarios: 0 },
    ]);
  });

  it('keeps on a use case of the screen the pages its execs open, and none on another', () => {
    const placeOrder = { name: 'placeOrder', description: 'Place an order', routes: [], ui: { access: 'public', pages: ['CartPage', 'CheckoutPage'] } };
    const report = buildReportModel(withUseCases([], [placeOrder, mailConfirmation]));

    expect(report.actions.find((action) => action.name === 'Place an order')?.openedPages).toEqual(['CartPage', 'CheckoutPage']);
    expect(report.actions.find((action) => action.name === 'Mail the order confirmation')).not.toHaveProperty('openedPages');
  });

  it('gives a use case a request and a message trigger both checklists', () => {
    const closeOrder = { name: 'closeOrder', description: 'Close the order', routes: [{ method: 'POST', path: '/orders/:id/close' }], access: 'authenticated', message: 'orderConfirmed' };
    const report = buildReportModel(
      withUseCases(
        [
          scenario({ actors: ['customer'], actions: ['Close the order'], outcomes: ['200'] }),
          triggering('Close the order', { line: 2, writes: [profiles] }),
        ],
        [closeOrder],
      ),
    );
    const entry = report.actions.find((action) => action.name === 'Close the order');

    expect(entry?.cases.find((c) => c.kind === 'nominal')).toMatchObject({ covered: true, scenarios: 1 });
    expect(eventCasesOf(report, 'Close the order')['nominal']).toMatchObject({ covered: true, scenarios: 1 });
  });

  it('attributes the writes of a triggered scenario to its use case', () => {
    const report = buildReportModel(withUseCases([triggering('Mail the order confirmation', { writes: [profiles] })], [mailConfirmation]));

    expect(report.actions.find((action) => action.name === 'Mail the order confirmation')?.effects.map((effect) => effect.label)).toEqual(['Grant access']);
    expect(report.ambiguousWrites).toBe(0);
  });

  it('names on each event the use cases it triggers, and keeps no checklist of its own', () => {
    const report = buildReportModel(withUseCases([], [mailConfirmation, prepareShipment]));
    const event = report.events.find((candidate) => candidate.id === 'OrderConfirmed');

    expect(event?.useCases).toEqual(['Mail the order confirmation', 'Prepare the shipment']);
    expect(event).not.toHaveProperty('cases');
  });
});

// The linkable output of a service is a bus event, and also a WS push: orders receives an
// event and pushes it to the front. The push carries a `type` (convention 009), so it joins, though its `push` family
// stays apart from events.
describe('buildReportModel — emittedEvents (cross-service edge)', () => {
  const runWith = (system: string, sample: string): ScenarioRun =>
    ({
      feature: 'F',
      scenario: 'S',
      observedEffects: [{ system, change: { kind: 'entries', count: 1 }, samples: [sample] }],
    }) as unknown as ScenarioRun;

  const withFamily = (family: SystemFamily, run: ScenarioRun): ReadonlyArray<string> =>
    buildReportModel({ ...resultOf([]), families: [family] }, { runs: [run] }).emittedEvents;

  // The socket.io transport overwrites the `type` (« data »): the emitted identity is the subject, the name on the wire.
  it('captures a WS push in emittedEvents by its subject, not its transport type', () => {
    const family: SystemFamily = {
      variable: 'notifications',
      system: 'push:client',
      family: 'push',
      label: 'Real-time push',
      icon: '📡',
      outbound: true,
    };
    const run = runWith('ws:stockLevelUpdated', '{"sku":"SKU-1","type":"data"}');

    expect(withFamily(family, run)).toEqual(['stockLevelUpdated']);
  });

  // What a page sends as it connects is attributed to no use case, yet the service did send it.
  it('captures a push the run attributed to no use case, among the other reactions', () => {
    const family: SystemFamily = { variable: 'live', system: 'live', family: 'push', label: 'Live channel', icon: '📡', outbound: true };
    const run = { feature: 'F', scenario: 'S', otherReactions: [{ system: 'live:mute', samples: ['{"orderId":"o-1"}'] }] } as unknown as ScenarioRun;

    expect(withFamily(family, run)).toEqual(['mute']);
  });

  // The subject is named after the push system that carries it.
  it('captures a push named after its system by its subject', () => {
    const family: SystemFamily = {
      variable: 'notifications',
      system: 'push:client',
      family: 'push',
      label: 'Real-time push',
      icon: '📡',
      outbound: true,
    };
    const run = runWith('push:client:stockLevelUpdated', '{"sku":"SKU-1","type":"data"}');

    expect(withFamily(family, run)).toEqual(['stockLevelUpdated']);
  });

  // 138: the run names each journal of a bus view after its topic, never after the view.
  it('emits the events of every topic a bus view declares, and joins a view whose topics were not read by its name', () => {
    const published: SystemFamily = { variable: 'published', system: 'bus:order-events', family: 'event', label: 'Event bus', icon: '📨', outbound: true, topics: ['orders', 'shipping'] };
    const stock: SystemFamily = { variable: 'stock', system: 'bus:stock', family: 'event', label: 'Event bus', icon: '📨', outbound: true };
    const run = {
      feature: 'F',
      scenario: 'S',
      observedEffects: [
        { system: 'bus:orders', change: { kind: 'entries', count: 1 }, samples: ['{"type":"OrderPlaced"}'] },
        { system: 'bus:shipping', change: { kind: 'entries', count: 1 }, samples: ['{"type":"ParcelShipped"}'] },
        { system: 'bus:stock', change: { kind: 'entries', count: 1 }, samples: ['{"type":"StockReserved"}'] },
        { system: 'bus:order-events', change: { kind: 'entries', count: 1 }, samples: ['{"type":"Guessed"}'] },
      ],
    } as unknown as ScenarioRun;

    expect(buildReportModel({ ...resultOf([]), families: [published, stock] }, { runs: [run] }).emittedEvents).toEqual(['OrderPlaced', 'ParcelShipped', 'StockReserved']);
  });

  // 135: only the page or the service emits on its push channel; on a bus, a former step may have published itself.
  it('counts what a scenario not migrated yet pushed, never what it put on a bus', () => {
    const families: SystemFamily[] = [
      { variable: 'livePush', system: 'live', family: 'push', label: 'Real-time push', icon: '📡', outbound: true },
      { variable: 'orders', system: 'bus:orders', family: 'event', label: 'Event bus', icon: '📨', outbound: true },
    ];
    const run = {
      feature: 'F',
      scenario: 'S',
      effectsWhileNotMigrated: [
        { system: 'live:mute', change: { kind: 'entries', count: 1 }, samples: ['{"orderId":"o-1"}'] },
        { system: 'kafka:orders', change: { kind: 'entries', count: 1 }, samples: ['{"type":"OrderPlaced"}'] },
      ],
    } as unknown as ScenarioRun;

    expect(buildReportModel({ ...resultOf([]), families: families }, { runs: [run] }).emittedEvents).toEqual(['mute']);
  });

  it('ignores a write of a family that does not link, even with a `type` in its payload', () => {
    const family: SystemFamily = {
      variable: 'orderDb',
      system: 'db:orders',
      family: 'database',
      label: 'Database',
      icon: '🗄️',
      outbound: false,
    };
    const run = runWith('db:orders', '{"type":"OrderPlaced"}');

    expect(withFamily(family, run)).toEqual([]);
  });
});

describe('buildReportModel — front pages', () => {
  const tasksPage = { variable: 'TasksPage', kind: 'page' as const, route: '/tasks', role: 'CONTENT', regions: [], targets: [] };
  const frame = (url: string) => ({ moment: 'outcome' as const, url, viewport: { width: 1, height: 1 }, scroll: { x: 0, y: 0 }, snapshot: null, step: 0 });
  const run = (urls: string[]): ScenarioRun => ({
    feature: 'test/integration/features/order/x.feature',
    scenario: 'un scénario',
    line: 1,
    status: 'passed',
    durationMs: 1,
    replay: urls.map(frame),
  });

  it('gives a front scenario the journey of pages its run went through', () => {
    const result = { ...resultOf([scenario({})]), pages: [tasksPage] } as CheckResult;
    const model = buildReportModel(result, { runs: [run(['http://h/', 'http://h/tasks'])] });
    expect(model.scenarios[0]?.journey).toEqual(['/', '/tasks']);
    expect(model.pages[0]?.scenarios).toEqual(['order/x.feature:1|un scénario']);
  });

  it('gives each way the journey of its variant', () => {
    const result = { ...resultOf([scenario({})]), pages: [tasksPage] } as CheckResult;
    const variant = { ...run(['http://h/', 'http://h/tasks']), feature: '/tmp/0/order/x.feature', scenario: 'un scénario · via the Tâches tab' };
    const model = buildReportModel(result, { runs: [run(['http://h/tasks']), variant] });

    expect(model.scenarios[0]?.journey).toEqual(['/tasks']);
    expect(model.scenarios[0]?.ways).toEqual([{ way: 'the Tâches tab', journey: ['/', '/tasks'] }]);
  });

  it('gives a front scenario the pages it reached in each state of its actor', () => {
    const result = { ...resultOf([scenario({})]), pages: [tasksPage] } as CheckResult;
    const anonymous = { actor: 'visitor', authenticated: false };
    const signedIn = { actor: 'visitor', authenticated: true };
    const signingIn: ScenarioRun = { ...run([]), replay: [{ ...frame('http://h/login'), act: anonymous }, { ...frame('http://h/tasks'), act: signedIn }] };
    const model = buildReportModel(result, { runs: [signingIn] });

    expect(model.scenarios[0]?.visits).toEqual([
      { route: '/login', act: anonymous },
      { route: '/tasks', act: signedIn },
    ]);
  });

  it('counts on the page asked for the refusal a Then.UI.AccessDenied confirmed, the guard having no page of its own', () => {
    const result = { ...resultOf([scenario({})]), pages: [{ ...tasksPage, access: 'authenticated' as const }] } as CheckResult;
    const asked = { ...frame('http://h/'), moment: 'gesture' as const, gesture: { verb: 'navigate' as const, value: 'http://h/tasks', target: {} } };
    const refused: ScenarioRun = { ...run([]), replay: [asked, frame('http://h/')], refusal: { kind: 'unauthenticated', atOpening: true } };
    const model = buildReportModel(result, { runs: [refused] });

    expect(model.scenarios[0]?.access).toEqual([{ target: '/tasks', landed: '/', outcome: 'UNAUTHENTICATED' }]);
  });

  it('leaves a back corpus without pages or journeys', () => {
    const model = buildReportModel(resultOf([scenario({})]), { runs: [run(['http://h/tasks'])] });
    expect(model.pages).toEqual([]);
    expect(model.scenarios[0]?.journey).toBeUndefined();
  });
});

describe('a run on several stacks', () => {
  const onStack = (stack: string, status: ScenarioRun['status']): ScenarioRun => ({
    feature: 'test/integration/features/order/x.feature',
    scenario: 'un scénario',
    line: 1,
    status,
    durationMs: 1,
    stack,
  });
  const model = buildReportModel(resultOf([scenario({ actions: ['Lire une commande'] })]), { runs: [
    onStack('mysql + kafka', 'passed'),
    onStack('postgres + rabbit', 'failed'),
  ] });

  it('counts each scenario once, on the reference stack', () => {
    expect(model.execution?.summary).toMatchObject({ total: 1, passed: 1, failed: 0 });
  });

  it('keeps the run of each other stack under its own key, for the scenario view', () => {
    expect(model.execution?.byScenario['order/x.feature:1|un scénario']?.status).toBe('passed');
    expect(model.execution?.byScenario['order/x.feature:1|un scénario · on postgres + rabbit']?.status).toBe('failed');
  });

  it('names every stack, and the divergence between them', () => {
    expect(model.execution?.stacks).toEqual(['mysql + kafka', 'postgres + rabbit']);
    expect(model.execution?.matrix?.divergent).toEqual(['order/x.feature:1|un scénario']);
  });

  it('draws the sequence of each stack, so that a divergence is read on the stack that failed', () => {
    const sequence = {
      traceId: 't',
      lifelines: [],
      steps: [{ spanId: 'a', category: 'http.in' as const, name: 'GET', startUnixNano: '0', endUnixNano: '1', status: 'ok' as const, depth: 0, attributes: {} }],
    };
    const traced = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Lire une commande'] })]), { runs: [
      { ...onStack('mysql + kafka', 'passed'), sequence },
      { ...onStack('postgres + rabbit', 'failed'), sequence },
    ], project: 'orders' });
    const byScenario = traced.execution?.byScenario ?? {};

    expect(byScenario['order/x.feature:1|un scénario · on postgres + rabbit']?.sequenceView).toEqual(byScenario['order/x.feature:1|un scénario']?.sequenceView);
    expect(byScenario['order/x.feature:1|un scénario']?.sequenceView?.participants.map((participant) => participant.name)).toEqual(['customer', 'orders']);
  });
});

describe('buildReportModel — the declared scope read', () => {
  const outOfScope: ScenarioRun['scopedActs'] = [
    { actor: 'customer', actorScopes: ["the customer's account"], targets: [{ resource: 'w-1', scopes: ['another account'] }] },
  ];
  const inScope: ScenarioRun['scopedActs'] = [
    { actor: 'customer', actorScopes: ["the customer's account"], targets: [{ resource: 'w-1', scopes: ["the customer's account"] }] },
  ];
  const removing = (over: Partial<Parameters<typeof scenario>[0]> = {}) =>
    scenario({
      scenario: 'A warehouse of another account is not removed',
      actors: ['customer'],
      actions: ['Remove a warehouse'],
      outcomes: ['204'],
      resourceScope: ['another account'],
      resourceScopeExplicit: true,
      ...over,
    });
  const runOf = (model: ReturnType<typeof scenario>, over: Partial<ScenarioRun>): ScenarioRun => ({
    feature: model.feature,
    scenario: model.scenario,
    line: model.line,
    status: 'passed',
    durationMs: 1,
    ...over,
  });
  const modelOf = (models: ReturnType<typeof scenario>[], runs?: ScenarioRun[], actions?: CheckResult['actions']) =>
    buildReportModel(resultOf(models, actions), { runs });
  const caseOf = (built: ReturnType<typeof modelOf>, kind: string) => built.actions[0]?.cases.find((entry) => entry.kind === kind);

  it('reads an out of scope 2xx that moved nothing as an isolation, which covers the forbidden case', () => {
    const removeOthers = removing();
    const built = modelOf([removeOthers], [runOf(removeOthers, { scopedActs: outOfScope, measuredUnchanged: ['db:orders.orderHistory'] })]);

    expect(built.actions[0]?.contexts[0]?.outcomes[0]).toEqual({ code: '204', grant: 'neutralised', reason: null });
    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'neutralised', reason: null });
    expect(caseOf(built, 'forbidden')).toMatchObject({ covered: true, outcomes: ['204'] });
    expect(caseOf(built, 'nominal')?.covered).toBe(false);
  });

  // A variable scope ({owner:scope}) shows no label: its context is named by the relation alone.
  it('keeps the contexts of a variable scope, named by their relation, neutralised included', () => {
    const hideOthers = removing({ scenario: 'Hiding the order of another customer', resourceScope: [] });
    const hideOwn = removing({ scenario: 'Hiding their own order', line: 9, resourceScope: [] });
    const built = modelOf(
      [hideOthers, hideOwn],
      [runOf(hideOthers, { scopedActs: outOfScope, measuredUnchanged: ['db:orders.orders'] }), runOf(hideOwn, { scopedActs: inScope })],
    );

    expect(built.actions[0]?.contexts).toEqual([
      expect.objectContaining({ access: [], resourceScope: [], scopeRelation: 'inScope', outcomes: [{ code: '204', grant: 'allowed', reason: null }] }),
      expect.objectContaining({ access: [], resourceScope: [], scopeRelation: 'outOfScope', outcomes: [{ code: '204', grant: 'neutralised', reason: null }] }),
    ]);
  });

  it('allows the actor whose own resource it acted on, the out of scope attempt neutralised in its context alone', () => {
    const hideOthers = removing({ scenario: 'Hiding the order of another customer', resourceScope: [] });
    const hideOwn = removing({ scenario: 'Hiding their own order', line: 9, resourceScope: [] });
    const built = modelOf(
      [hideOthers, hideOwn],
      [runOf(hideOthers, { scopedActs: outOfScope, measuredUnchanged: ['db:orders.orders'] }), runOf(hideOwn, { scopedActs: inScope })],
    );

    expect(built.actions[0]?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
    expect(built.actions[0]?.contexts.map((context) => context.outcomes[0]?.grant)).toEqual(['allowed', 'neutralised']);
  });

  it('puts on the actor no possible leak that only its call without a token made, on a reserved route', () => {
    const reserved = [{ name: 'removeWarehouse', description: 'Remove a warehouse', routes: [{ method: 'DELETE', path: '/warehouses/:id' }], access: 'authenticated' }] as unknown as CheckResult['actions'];
    const withToken = removing();
    const withoutToken = removing({ scenario: 'A warehouse of another account is removed without a token', line: 9 });
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const built = modelOf(
      [withToken, withoutToken],
      [
        runOf(withToken, { scopedActs: outOfScope, measuredUnchanged: ['db:orders.orderHistory'], acts: [{ actor: 'customer', authenticated: true }] }),
        runOf(withoutToken, { scopedActs: outOfScope, observedEffects: moved, acts: [{ actor: 'customer', authenticated: false }] }),
      ],
      reserved,
    );

    expect(built.actions[0]?.rights).toEqual([{ actor: 'customer', grant: 'neutralised', reason: null }]);
    expect(built.actions[0]?.contexts[0]?.outcomes).toEqual([{ code: '204', grant: 'neutralised', reason: null }]);
    expect(built.actions[0]?.accessSignal).toBe('openWithoutToken');
  });

  it('judges the out of scope attempt of each type of actor on its own runs, a leak of one never colouring the other', () => {
    const clerkRemoves = removing({ scenario: 'A clerk removes the warehouse of another account', actors: ['clerk'] });
    const customerRemoves = removing({ line: 9 });
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const clerkOutOfScope = outOfScope!.map((act) => ({ ...act, actor: 'clerk' }));
    const built = modelOf(
      [clerkRemoves, customerRemoves],
      [runOf(clerkRemoves, { scopedActs: clerkOutOfScope, observedEffects: moved }), runOf(customerRemoves, { scopedActs: outOfScope, measuredUnchanged: ['db:orders.orderHistory'] })],
    );

    expect(built.actions[0]?.contexts.map((context) => [context.actor, context.outcomes[0]?.grant])).toEqual([
      ['clerk', 'possibleLeak'],
      ['customer', 'neutralised'],
    ]);
  });

  it('reads ownership on the runs that passed alone, an effect a failed scenario moved proving no leak', () => {
    const neutralised = removing();
    const failedMoving = removing({ scenario: 'A warehouse of another account is removed, failed', line: 9 });
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const built = modelOf(
      [neutralised, failedMoving],
      [runOf(neutralised, { scopedActs: outOfScope, measuredUnchanged: ['db:orders.orderHistory'] }), runOf(failedMoving, { status: 'failed', scopedActs: outOfScope, observedEffects: moved })],
    );

    expect(built.actions[0]?.rights).toEqual([{ actor: 'customer', grant: 'neutralised', reason: null }]);
  });

  it('denounces an out of scope 2xx that moved something as a possible leak, covering no case', () => {
    const removeOthers = removing();
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const built = modelOf([removeOthers], [runOf(removeOthers, { scopedActs: outOfScope, observedEffects: moved })]);

    expect(built.scopeFindings).toEqual([{ scenario: removeOthers.scenario, feature: removeOthers.feature, reading: 'possibleLeak', resource: 'w-1' }]);
    expect(caseOf(built, 'nominal')?.covered).toBe(false);
    expect(caseOf(built, 'forbidden')?.covered).toBe(false);
  });

  it('shows the same possible leak in the rights and in the contexts of a use case', () => {
    const removeOthers = removing();
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const built = modelOf([removeOthers], [runOf(removeOthers, { scopedActs: outOfScope, observedEffects: moved })]);

    expect(built.actions[0]?.contexts[0]).toMatchObject({ scopeRelation: 'outOfScope', outcomes: [{ code: '204', grant: 'possibleLeak' }] });
    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'possibleLeak', reason: null });
  });

  const readingOthers = () => removing({ scenario: 'The warehouse of another account is not shown', actions: ['Show a warehouse'], outcomes: ['200'] });
  const showing = [{ name: 'showWarehouse', description: 'Show a warehouse', routes: [{ method: 'GET', path: '/warehouses/:id' }] }] as unknown as CheckResult['actions'];
  const answeredOutOfScope = (emptyResponse?: boolean) => outOfScope!.map((act) => ({ ...act, status: 200, ...(emptyResponse === undefined ? {} : { emptyResponse }) }));

  it('shows an out of scope read whose response held something as a possible leak in the rights and in the contexts', () => {
    const readOthers = readingOthers();
    const built = modelOf([readOthers], [runOf(readOthers, { scopedActs: answeredOutOfScope(false) })], showing);

    expect(built.actions[0]?.contexts[0]).toMatchObject({ scopeRelation: 'outOfScope', outcomes: [{ code: '200', grant: 'possibleLeak' }] });
    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'possibleLeak', reason: null });
  });

  it('tells a use case whose routes only read from one that writes, so its contexts can explain each in its own words', () => {
    const readOthers = readingOthers();
    const removeOthers = removing();

    expect(modelOf([readOthers], [runOf(readOthers, { scopedActs: answeredOutOfScope(false) })], showing).actions[0]?.readOnly).toBe(true);
    expect(modelOf([removeOthers], [runOf(removeOthers, { scopedActs: answeredOutOfScope() })]).actions[0]?.readOnly).toBe(false);
  });

  it('neutralises an out of scope read whose response held nothing, in the rights, the contexts and the cases alike', () => {
    const readOthers = readingOthers();
    const built = modelOf([readOthers], [runOf(readOthers, { scopedActs: answeredOutOfScope(true) })], showing);

    expect(built.actions[0]?.contexts[0]).toMatchObject({ scopeRelation: 'outOfScope', outcomes: [{ code: '200', grant: 'neutralised' }] });
    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'neutralised', reason: null });
    expect(built.scopeFindings).toEqual([]);
    expect(caseOf(built, 'forbidden')?.covered).toBe(true);
  });

  it('says nothing of an out of scope read whose response was not recorded, as of a write nothing measured', () => {
    const readOthers = readingOthers();
    const built = modelOf([readOthers], [runOf(readOthers, { scopedActs: answeredOutOfScope() })], showing);

    expect(built.actions[0]?.rights[0]?.grant).toBe('unmeasured');
    expect(built.scopeFindings).toEqual([]);
  });

  it('shows the possible leak of an actor even when the same actor also succeeds on its own resource', () => {
    const removeOthers = removing();
    const removeOwn = removing({ scenario: 'A warehouse of their own account is removed', line: 9, resourceScope: ["the customer's account"] });
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const built = modelOf(
      [removeOthers, removeOwn],
      [runOf(removeOthers, { scopedActs: outOfScope, observedEffects: moved }), runOf(removeOwn, { scopedActs: inScope, observedEffects: moved })],
    );

    expect(built.actions[0]?.rights[0]?.grant).toBe('possibleLeak');
  });

  it('denounces an out of scope read whose response held something as a possible leak', () => {
    const readOthers = readingOthers();
    const built = modelOf([readOthers], [runOf(readOthers, { scopedActs: answeredOutOfScope(false) })], showing);

    expect(built.scopeFindings.map((finding) => finding.reading)).toEqual(['possibleLeak']);
  });

  it('judges the scope on the status the act received when no phrase checks it', () => {
    const readOthers = removing({ scenario: 'The warehouse of another account is not shown', actions: ['Show a warehouse'], outcomes: [] });
    const built = modelOf([readOthers], [runOf(readOthers, { scopedActs: answeredOutOfScope(false) })], showing);

    expect(built.scopeFindings.map((finding) => finding.reading)).toEqual(['possibleLeak']);
  });

  it('prefers the status the act received to the one its phrase reads', () => {
    const removeOthers = removing({ outcomes: ['403'] });
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const answered = outOfScope!.map((act) => ({ ...act, status: 204 }));
    const built = modelOf([removeOthers], [runOf(removeOthers, { scopedActs: answered, observedEffects: moved })]);

    expect(built.scopeFindings.map((finding) => finding.reading)).toEqual(['possibleLeak']);
  });

  it('says nothing of an out of scope 2xx whose effects nothing measured', () => {
    const removeOthers = removing();
    const built = modelOf([removeOthers], [runOf(removeOthers, { scopedActs: outOfScope })]);

    expect(built.actions[0]?.rights[0]?.grant).toBe('unmeasured');
    expect(built.scopeFindings).toEqual([]);
  });

  it('counts an out of scope refusal as the forbidden case, a 404 included', () => {
    const hidden = removing({ outcomes: ['404'] });
    const built = modelOf([hidden], [runOf(hidden, { scopedActs: outOfScope })]);

    expect(caseOf(built, 'forbidden')).toMatchObject({ covered: true, outcomes: ['404'] });
    expect(caseOf(built, 'notFound')?.covered).toBe(false);
  });

  it('reads a 404 beyond the declared scope as a refusal of scope, the resource hidden from the actor', () => {
    const hidden = removing({ outcomes: ['404'] });
    const built = modelOf([hidden], [runOf(hidden, { scopedActs: outOfScope })]);

    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: 'scope' });
    expect(built.actions[0]?.contexts[0]?.outcomes).toEqual([{ code: '404', grant: 'refused', reason: 'scope' }]);
  });

  it('keeps a 404 within the scope inconclusive: the resource may simply be missing', () => {
    const missing = removing({ outcomes: ['404'] });
    const built = modelOf([missing], [runOf(missing, { scopedActs: inScope })]);

    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'inconclusive', reason: null });
  });

  it('names no finding for a refusal within the scope: its cause may be a state, data or a business rule', () => {
    const refused = removing({ scenario: 'An own warehouse is refused', outcomes: ['403'] });
    const built = modelOf([refused], [runOf(refused, { scopedActs: inScope })]);

    expect(built.scopeFindings).toEqual([]);
  });

  it('never gives the scope as the cause of a refusal within it', () => {
    const refused = removing({ scenario: 'An own warehouse is refused', outcomes: ['403'] });
    const built = modelOf([refused], [runOf(refused, { scopedActs: inScope })]);

    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: null });
    expect(built.actions[0]?.contexts[0]?.outcomes).toEqual([{ code: '403', grant: 'refused', reason: null }]);
  });

  it('gives the role as the cause of a refusal within the scope once a role was set, the scope ruled out', () => {
    const refused = removing({ scenario: 'A viewer cannot remove an own warehouse', outcomes: ['403'], actorSettings: [actorSetting('customer', { roles: ['viewer'], rolesExplicit: true })] });
    const built = modelOf([refused], [runOf(refused, { scopedActs: inScope })]);

    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: 'role' });
    expect(built.actions[0]?.contexts[0]?.outcomes).toEqual([{ code: '403', grant: 'refused', reason: 'role' }]);
  });

  it('still gives the scope as the cause of a refusal beyond it', () => {
    const refused = removing({ outcomes: ['403'] });
    const built = modelOf([refused], [runOf(refused, { scopedActs: outOfScope })]);

    expect(built.actions[0]?.rights[0]).toEqual({ actor: 'customer', grant: 'refused', reason: 'scope' });
    expect(built.actions[0]?.contexts[0]?.outcomes).toEqual([{ code: '403', grant: 'refused', reason: 'scope' }]);
  });

  it('tells each scenario the case it tests and where it stood against the scope', () => {
    const own = removing({ scenario: 'An own warehouse is removed' });
    const removeOthers = removing({ line: 9 });
    const moved = [{ system: 'db:orders.orderHistory.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const built = modelOf([own, removeOthers], [runOf(own, { scopedActs: inScope }), runOf(removeOthers, { scopedActs: outOfScope, observedEffects: moved })]);

    expect(built.scenarios[0]).toMatchObject({ cases: ['nominal'], scope: { relation: 'inScope', reading: 'nominal' } });
    expect(built.scenarios[1]).toMatchObject({ cases: [], scope: { relation: 'outOfScope', reading: 'possibleLeak' } });
  });

  it('tells a scenario its case by the code alone without a run', () => {
    const own = removing({ scenario: 'An own warehouse is removed' });
    const built = modelOf([own]);

    expect(built.scenarios[0]?.cases).toEqual(['nominal']);
    expect(built.scenarios[0]?.scope).toBeUndefined();
  });

  it('keeps a 2xx within the scope nominal', () => {
    const own = removing({ scenario: 'An own warehouse is removed' });
    const built = modelOf([own], [runOf(own, { scopedActs: inScope })]);

    expect(caseOf(built, 'nominal')?.covered).toBe(true);
    expect(built.actions[0]?.rights[0]?.grant).toBe('allowed');
    expect(built.scopeFindings).toEqual([]);
  });

  it('names a success it cannot judge, with its resource and why', () => {
    const unplaced = removing({ scenario: 'A warehouse is removed' });
    const acts: ScenarioRun['scopedActs'] = [{ actor: 'customer', actorScopes: ['x'], targets: [{ resource: 'w-9', scopes: [] }] }];
    const built = modelOf([unplaced], [runOf(unplaced, { scopedActs: acts })]);

    expect(built.scopeFindings).toEqual([
      { scenario: unplaced.scenario, feature: unplaced.feature, reading: 'unjudgedSuccess', resource: 'w-9', cause: 'resourceWithoutScope' },
    ]);
  });

  it('judges nothing, and names nothing, for an act that targets no resource or without a run', () => {
    const removeOthers = removing();
    const withoutTarget = modelOf([removeOthers], [runOf(removeOthers, { measuredUnchanged: ['db:orders.orderHistory'] })]);
    const withoutRun = modelOf([removeOthers]);

    for (const built of [withoutTarget, withoutRun]) {
      expect(built.scopeFindings).toEqual([]);
      expect(caseOf(built, 'nominal')?.covered).toBe(true);
      expect(caseOf(built, 'forbidden')?.covered).toBe(false);
    }
  });

  it('splits in and out of scope into two branches, without a phrase for each', () => {
    const own = removing({ scenario: 'An own warehouse is removed' });
    const others = removing({ outcomes: ['403'] });
    const built = modelOf([own, others], [runOf(own, { scopedActs: inScope }), runOf(others, { scopedActs: outOfScope })]);

    expect(built.actions[0]?.branches.map((branch) => [branch.scopeRelation, branch.outcomes])).toEqual([
      ['inScope', ['204']],
      ['outOfScope', ['403']],
    ]);
  });
});

describe('buildReportModel — cases that do not apply and ambiguous cases', () => {
  const listOrderHistory = { name: 'listOrderHistory', description: 'List the order history', routes: [{ method: 'GET', path: '/v1/order-history' }] };
  const caseOf = (cases: readonly { kind: string }[] | undefined, kind: string) => cases?.find((c) => c.kind === kind);

  it('marks "resource not found" not applicable for a list, and takes it out of the score', () => {
    const model = buildReportModel(
      resultOf([scenario({ actors: ['customer'], actions: ['List the order history'], outcomes: ['200'] })], [listOrderHistory] as never),
    );

    expect(caseOf(model.actions[0]?.cases, 'notFound')).toMatchObject({ applies: false, covered: false });
    expect(model.synthesis.score.totalCases).toBe(3);
  });

  const addWarehouse = [{ name: 'addWarehouse', description: 'Add a warehouse', routes: [] }] as unknown as CheckResult['actions'];

  it('keeps the total of cases when a scenario checks a 400: the refusal is covered, outside the count', () => {
    const placed = scenario({ actors: ['customer'], actions: ['Add a warehouse'], outcomes: ['201'] });
    const refused = scenario({ actors: ['customer'], actions: ['Add a warehouse'], outcomes: ['400'], actorSettings: [actorSetting('customer', { facts: ['the warehouse is open'] })] });
    const withRefusal = buildReportModel(resultOf([placed, refused], addWarehouse));
    const withoutRefusal = buildReportModel(resultOf([placed], addWarehouse));

    expect(caseOf(withRefusal.actions[0]?.cases, 'badRequest')).toMatchObject({ expected: false, covered: true });
    expect(caseOf(withRefusal.actions[0]?.cases, 'malformed')).toBeUndefined();
    expect(withRefusal.synthesis.score).toMatchObject({ coveredCases: 1, totalCases: 4 });
    expect(withoutRefusal.synthesis.score).toMatchObject({ coveredCases: 1, totalCases: 4 });
  });
});

describe('buildReportModel — the access an action declares', () => {
  const declared = (description: string, route: string, access?: HttpAccess) => {
    const [method = 'GET', path = '/'] = route.split(' ');
    return { name: 'x', description, routes: [{ method, path }], ...(access === undefined ? {} : { access }) };
  };
  const modelOf = (models: ScenarioModel[], actions: unknown[], actorKinds: Record<string, string> = {}) =>
    buildReportModel({ ...resultOf(models, actions as CheckResult['actions']), actorKinds } as CheckResult);
  const casesOf = (entry: { cases: readonly { kind: string }[] } | undefined) => Object.fromEntries((entry?.cases ?? []).map((c) => [c.kind, c]));

  it('reads the 401 of a login route as refused credentials, the case its template expects', () => {
    const model = modelOf(
      [
        scenario({ actors: ['alice'], actions: ['Sign in'], outcomes: ['200'] }),
        scenario({ actors: ['alice'], actions: ['Sign in'], outcomes: ['401'], line: 2 }),
      ],
      [declared('Sign in', 'POST /sessions', 'login')],
    );
    const cases = casesOf(model.actions[0]);

    expect(cases['credentialsRefused']).toMatchObject({ expected: true, applies: true, covered: true, outcomes: ['401'] });
    expect(cases['unauthenticated']).toMatchObject({ applies: false, covered: false });
    expect(cases['forbidden']).toMatchObject({ applies: false });
    // Nominal and refused credentials covered; no path parameter, no 404.
    expect(model.synthesis.score).toMatchObject({ coveredCases: 2, totalCases: 2 });
  });

  it('tells a scenario of a login route the case it tests', () => {
    const model = modelOf([scenario({ actors: ['alice'], actions: ['Sign in'], outcomes: ['401'] })], [declared('Sign in', 'POST /sessions', 'login')]);

    expect(model.scenarios[0]?.cases).toEqual(['credentialsRefused']);
  });

  it('expects no caller without a token nor refusal on a public route', () => {
    const model = modelOf([scenario({ actors: ['visitor'], actions: ['Create an account'], outcomes: ['201'] })], [declared('Create an account', 'POST /customers', 'public')]);
    const cases = casesOf(model.actions[0]);

    expect(cases['unauthenticated']).toMatchObject({ expected: true, applies: false });
    expect(cases['forbidden']).toMatchObject({ expected: true, applies: false });
    expect(model.actions[0]?.accessSignal).toBeUndefined();
  });

  it('asks whether a public route wants a token once it answered 401', () => {
    const model = modelOf(
      [scenario({ actors: ['visitor'], actions: ['Browse'], outcomes: ['401'] })],
      [declared('Browse', 'GET /products', 'public')],
    );

    expect(model.actions[0]?.accessSignal).toBe('unauthenticatedOnPublic');
    expect(model.synthesis.questions).toContainEqual({ action: 'Browse', kind: 'access', signal: 'unauthenticatedOnPublic' });
  });

  it('owes the refusal of a signed-in caller only to a route that asks for a right, and to one whose access is unread', () => {
    const signedIn = [scenario({ actors: ['alice'], actions: ['Cancel an order'], outcomes: ['204'] })];
    const forbiddenOf = (access?: HttpAccess) => casesOf(modelOf(signedIn, [declared('Cancel an order', 'DELETE /orders/:id', access)]).actions[0])['forbidden'];

    expect(forbiddenOf('authenticated')).toMatchObject({ applies: false });
    expect(forbiddenOf('restricted')).toMatchObject({ expected: true, applies: true });
    expect(forbiddenOf()).toMatchObject({ expected: true, applies: true });
  });

  it('asks whether an authenticated route asks for a right once a signed-in caller was refused', () => {
    const model = modelOf([scenario({ actors: ['alice'], actions: ['Cancel an order'], outcomes: ['403'] })], [declared('Cancel an order', 'DELETE /orders/:id', 'authenticated')]);

    expect(casesOf(model.actions[0])['forbidden']).toMatchObject({ applies: false, covered: true });
    expect(model.actions[0]?.accessSignal).toBe('forbiddenOnAuthenticated');
    expect(model.synthesis.questions).toContainEqual({ action: 'Cancel an order', kind: 'access', signal: 'forbiddenOnAuthenticated' });
  });

  it('asks nothing of a restricted route that refused a signed-in caller: it is what it declares', () => {
    const model = modelOf([scenario({ actors: ['alice'], actions: ['Cancel an order'], outcomes: ['403'] })], [declared('Cancel an order', 'DELETE /orders/:id', 'restricted')]);

    expect(model.actions[0]?.accessSignal).toBeUndefined();
  });

  it('says a caller without a token let through before a signed-in caller refused: the leak comes first', () => {
    const both = [scenario({ actors: ['visitor'], actions: ['Cancel an order'], outcomes: ['204'] }), scenario({ scenario: 'refused', actors: ['alice'], actions: ['Cancel an order'], outcomes: ['403'] })];

    expect(modelOf(both, [declared('Cancel an order', 'DELETE /orders/:id', 'authenticated')], { visitor: 'anonymous' }).actions[0]?.accessSignal).toBe('openWithoutToken');
  });

  it('keeps a possible leak among the questions of the home, however many routes ask for a right they do not declare', () => {
    const refusedOn = (action: string) => scenario({ scenario: `refused on ${action}`, actors: ['alice'], actions: [action], outcomes: ['403'] });
    const playedOnce = (action: string) => scenario({ scenario: `played ${action}`, actors: ['alice'], actions: [action], outcomes: ['200'] });
    const others = ['Count the orders', 'Export the orders', 'Find an order'];
    const models = [
      refusedOn('Archive an order'),
      refusedOn('Block an order'),
      scenario({ scenario: 'let through', actors: ['visitor'], actions: ['Zero an order'], outcomes: ['200'] }),
      ...others.map(playedOnce),
    ];
    const actions = ['Archive an order', 'Block an order', 'Zero an order', ...others].map((action) => declared(action, 'POST /orders/:id', 'authenticated'));

    expect(modelOf(models, actions, { visitor: 'anonymous' }).synthesis.questions).toContainEqual({ action: 'Zero an order', kind: 'access', signal: 'openWithoutToken' });
  });

  it('asks for the access of a route a caller without a token possibly leaked through: a possible leak is a 2xx too', () => {
    const removeOthers = scenario({ scenario: 'A visitor removes the warehouse of another account', actors: ['visitor'], actions: ['Remove a warehouse'], outcomes: ['204'], resourceScope: ['another account'], resourceScopeExplicit: true });
    const outOfScope = [{ actor: 'visitor', actorScopes: ['their account'], targets: [{ resource: 'w-1', scopes: ['another account'] }] }];
    const moved = [{ system: 'db:warehouses.removed', change: { kind: 'entries' as const, count: 1 }, samples: [] }];
    const run: ScenarioRun = { feature: removeOthers.feature, scenario: removeOthers.scenario, line: removeOthers.line, status: 'passed', durationMs: 1, scopedActs: outOfScope, observedEffects: moved };
    const built = buildReportModel({ ...resultOf([removeOthers], [declared('Remove a warehouse', 'DELETE /warehouses/:id', 'authenticated')] as unknown as CheckResult['actions']), actorKinds: { visitor: 'anonymous' } } as CheckResult, { runs: [run] });

    expect(built.actions[0]?.rights[0]?.grant).toBe('possibleLeak');
    expect(built.actions[0]?.accessSignal).toBe('openWithoutToken');
  });

  describe('a human actor the run measured presenting nothing', () => {
    const presentedNothing = (model: ScenarioModel, authenticated: readonly boolean[] = [false]): ScenarioRun => ({
      feature: model.feature,
      scenario: model.scenario,
      line: model.line,
      status: 'passed',
      durationMs: 1,
      acts: authenticated.map((state) => ({ actor: 'nina', authenticated: state })),
    });
    const built = (models: ScenarioModel[], access: HttpAccess, runs: ScenarioRun[]) =>
      buildReportModel({ ...resultOf(models, [declared('Read the opening hours', 'GET /opening-hours', access)] as unknown as CheckResult['actions']), actorKinds: { nina: 'human' } } as CheckResult, { runs });

    it('earns no right on a reserved route it got through, and the route is asked about as open without a token', () => {
      const reads = scenario({ actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });

      const model = built([reads], 'authenticated', [presentedNothing(reads)]);

      expect(model.actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'unknown', reason: null }]);
      expect(model.actions[0]?.accessSignal).toBe('openWithoutToken');
    });

    it('says nothing of a reserved route it was let through in a scenario the run failed: nothing passed', () => {
      const reads = scenario({ actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });

      const model = built([reads], 'authenticated', [{ ...presentedNothing(reads), status: 'failed' }]);

      expect(model.actions[0]?.accessSignal).toBeUndefined();
    });

    it('takes the success of its branch from the scenarios that passed, a failed 200 beside a passed 404 proving no leak', () => {
      const failedRead = scenario({ scenario: 'reads, failed', actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });
      const passedMiss = scenario({ scenario: 'misses, passed', line: 2, actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['404'] });

      const model = built([failedRead, passedMiss], 'authenticated', [{ ...presentedNothing(failedRead), status: 'failed' }, presentedNothing(passedMiss)]);

      expect(model.actions[0]?.accessSignal).toBeUndefined();
    });

    it('shows in the contexts of the sheet no success its rights no longer credit', () => {
      const reads = scenario({ actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'], actorSettings: [actorSetting('nina', { roles: ['reader'], rolesExplicit: true })] });

      const model = built([reads], 'authenticated', [presentedNothing(reads)]);

      expect(model.actions[0]?.contexts.flatMap((context) => context.outcomes.map((outcome) => outcome.code))).not.toContain('200');
    });

    it('keeps its right on a route whose access is not declared, asking only whether it wants a token', () => {
      const reads = scenario({ actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });
      const undeclared = buildReportModel(
        { ...resultOf([reads], [declared('Read the opening hours', 'GET /opening-hours')] as unknown as CheckResult['actions']), actorKinds: { nina: 'human' } } as CheckResult,
        { runs: [presentedNothing(reads)] },
      );

      expect(undeclared.actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(undeclared.actions[0]?.accessSignal).toBe('openWithoutToken');
    });

    it('judges each scenario of its branch apart: one passed without a token raises the signal, one with a token keeps the right', () => {
      const withToken = scenario({ scenario: 'reads with a token', actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });
      const withoutToken = scenario({ scenario: 'reads without', line: 2, actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });

      const model = built([withToken, withoutToken], 'authenticated', [presentedNothing(withToken, [true]), presentedNothing(withoutToken)]);

      expect(model.actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(model.actions[0]?.accessSignal).toBe('openWithoutToken');
    });

    it('takes from its rights a success only the scenario without a token gave, and keeps the code of the one with a token', () => {
      const missWithToken = scenario({ scenario: 'misses with a token', actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['404'] });
      const readWithout = scenario({ scenario: 'reads without', line: 2, actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });

      const model = built([missWithToken, readWithout], 'authenticated', [presentedNothing(missWithToken, [true]), presentedNothing(readWithout)]);

      expect(model.actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'inconclusive', reason: null }]);
      expect(model.actions[0]?.accessSignal).toBe('openWithoutToken');
    });

    it('raises nothing when its scenario without a token failed, the one with a token keeping the right', () => {
      const withToken = scenario({ scenario: 'reads with a token', actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });
      const withoutToken = scenario({ scenario: 'reads without', line: 2, actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });

      const model = built([withToken, withoutToken], 'authenticated', [presentedNothing(withToken, [true]), { ...presentedNothing(withoutToken), status: 'failed' }]);

      expect(model.actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(model.actions[0]?.accessSignal).toBeUndefined();
    });

    it('keeps its refusal: a reserved route that sent it away proves what it declares', () => {
      const refused = scenario({ actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['401'] });

      const model = built([refused], 'authenticated', [presentedNothing(refused)]);

      expect(model.actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'refused', reason: 'auth' }]);
      expect(model.actions[0]?.accessSignal).toBeUndefined();
    });

    it('keeps its right when one of its acts presented credentials, the run not telling which one the call made', () => {
      const reads = scenario({ actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });

      const model = built([reads], 'authenticated', [presentedNothing(reads, [false, true])]);

      expect(model.actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(model.actions[0]?.accessSignal).toBeUndefined();
    });

    it('keeps its right on a public route, and when no run measured it', () => {
      const reads = scenario({ actors: ['nina'], actions: ['Read the opening hours'], outcomes: ['200'] });

      expect(built([reads], 'public', [presentedNothing(reads)]).actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(built([reads], 'authenticated', []).actions[0]?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(built([reads], 'authenticated', []).actions[0]?.accessSignal).toBeUndefined();
    });
  });

  it('says nothing of a reserved route a declared anonymous caller was let through in a scenario the run failed: nothing passed', () => {
    const letThrough = scenario({ actors: ['visitor'], actions: ['Cancel an order'], outcomes: ['204'] });
    const failed: ScenarioRun = { feature: letThrough.feature, scenario: letThrough.scenario, line: letThrough.line, status: 'failed', durationMs: 1 };
    const built = (runs: ScenarioRun[]) =>
      buildReportModel({ ...resultOf([letThrough], [declared('Cancel an order', 'DELETE /orders/:id', 'authenticated')] as unknown as CheckResult['actions']), actorKinds: { visitor: 'anonymous' } } as CheckResult, { runs });

    expect(built([failed]).actions[0]?.accessSignal).toBeUndefined();
    expect(built([{ ...failed, status: 'passed' }]).actions[0]?.accessSignal).toBe('openWithoutToken');
  });

  describe('a right the run did not prove', () => {
    const reads = (over: Partial<ScenarioModel> = {}) => scenario({ actors: ['customer'], actions: ['Read an order'], outcomes: ['200'], ...over });
    const runOf = (model: ScenarioModel, status: ScenarioRun['status'] = 'passed', over: Partial<ScenarioRun> = {}): ScenarioRun => ({ feature: model.feature, scenario: model.scenario, line: model.line, status, durationMs: 1, ...over });
    const built = (models: ScenarioModel[], runs: ScenarioRun[], actorKinds: Record<string, string> = {}, access: HttpAccess = 'authenticated') =>
      buildReportModel({ ...resultOf(models, [declared('Read an order', 'GET /orders/:id', access)] as unknown as CheckResult['actions']), actorKinds } as CheckResult, { runs });

    it('keeps the right its failed scenario expects, as not proven', () => {
      const failed = reads();

      expect(built([failed], [runOf(failed, 'failed')]).actions[0]?.rights).toEqual([
        { actor: 'customer', grant: 'unproven', reason: null, expected: { grant: 'allowed', reason: null }, unproven: 'failed' },
      ]);
    });

    it('keeps the right a scenario the run did not play expects, as not proven', () => {
      const unplayed = reads();
      const other = reads({ scenario: 'another', line: 2, actors: ['clerk'] });

      expect(built([unplayed, other], [runOf(other)]).actions[0]?.rights).toEqual([
        { actor: 'clerk', grant: 'allowed', reason: null },
        { actor: 'customer', grant: 'unproven', reason: null, expected: { grant: 'allowed', reason: null }, unproven: 'notPlayed' },
      ]);
    });

    it('says the failure rather than the scenario not played, when one of each expects the right', () => {
      const failed = reads();
      const unplayed = reads({ scenario: 'not played', line: 2 });
      const other = reads({ scenario: 'another', line: 3, actors: ['clerk'] });

      expect(built([failed, unplayed, other], [runOf(failed, 'failed'), runOf(other)]).actions[0]?.rights[1]).toMatchObject({ grant: 'unproven', unproven: 'failed' });
    });

    it('reads the right from the scenarios that passed, a failed success beside a passed refusal proving nothing', () => {
      const refused = reads({ scenario: 'refused', outcomes: ['403'] });
      const failed = reads({ scenario: 'reads, failed', line: 2 });

      expect(built([refused, failed], [runOf(refused), runOf(failed, 'failed')]).actions[0]?.rights).toEqual([{ actor: 'customer', grant: 'refused', reason: null }]);
    });

    it('keeps unknown an actor measured without credentials whose only scenario failed: it expects no right', () => {
      const failed = reads();

      expect(built([failed], [runOf(failed, 'failed', { acts: [{ actor: 'customer', authenticated: false }] })], { customer: 'human' }).actions[0]?.rights).toEqual([
        { actor: 'customer', grant: 'unknown', reason: null },
      ]);
    });

    it('says not proven, code by code, in the contexts of the sheet', () => {
      const failed = reads({ actorSettings: [actorSetting('customer', { roles: ['reader'], rolesExplicit: true })] });

      expect(built([failed], [runOf(failed, 'failed')]).actions[0]?.contexts[0]?.outcomes).toEqual([
        { code: '200', grant: 'unproven', reason: null, expected: { grant: 'allowed', reason: null }, unproven: 'failed' },
      ]);
    });

    it('reads what is written without a run, as before', () => {
      expect(built([reads()], []).actions[0]?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
    });

    it('keeps as not played a scenario absent from the runs, though the run judged others', () => {
      const absent = reads();
      const judged = reads({ scenario: 'judged', line: 2, actors: ['clerk'], outcomes: ['403'] });

      expect(built([absent, judged], [runOf(judged)]).actions[0]?.rights.find((right) => right.actor === 'customer')).toMatchObject({ grant: 'unproven', unproven: 'notPlayed' });
    });

    it('expects nothing an effect measured of a success out of scope that no run proved', () => {
      const outOfScope = reads({ resourceScope: ['another account'], resourceScopeExplicit: true });
      const scopedActs = [{ actor: 'customer', actorScopes: ['their account'], targets: [{ resource: 'o-1', scopes: ['another account'] }] }];
      const pass: ScenarioRun = runOf(outOfScope, 'passed', { scopedActs });
      const relation = buildReportModel({ ...resultOf([outOfScope], [declared('Read an order', 'GET /orders/:id', 'authenticated')] as unknown as CheckResult['actions']) } as CheckResult, { runs: [pass] }).actions[0]?.branches[0]?.scopeRelation;
      const failed = buildReportModel({ ...resultOf([outOfScope], [declared('Read an order', 'GET /orders/:id', 'authenticated')] as unknown as CheckResult['actions']) } as CheckResult, { runs: [{ ...pass, status: 'failed' }] });

      expect(relation).toBe('outOfScope');
      expect(failed.actions[0]?.rights).toEqual([{ actor: 'customer', grant: 'unproven', reason: null, expected: { grant: 'unmeasured', reason: null }, unproven: 'failed' }]);
    });

    it('keeps in one context the code a passed scenario proved and says not proven the one only a failed scenario wrote', () => {
      const refused = reads({ scenario: 'refused', outcomes: ['403'], actorSettings: [actorSetting('customer', { roles: ['reader'], rolesExplicit: true })] });
      const failed = reads({ scenario: 'reads, failed', line: 2, actorSettings: [actorSetting('customer', { roles: ['reader'], rolesExplicit: true })] });

      expect(built([refused, failed], [runOf(refused), runOf(failed, 'failed')]).actions[0]?.contexts[0]?.outcomes).toEqual([
        { code: '200', grant: 'unproven', reason: null, expected: { grant: 'allowed', reason: null }, unproven: 'failed' },
        { code: '403', grant: 'refused', reason: 'role' },
      ]);
    });
  });

  it('asks for the access of an undeclared route a caller without a token succeeded on', () => {
    const anonymousSucceeds = [scenario({ actors: ['visitor'], actions: ['Browse'], outcomes: ['200'] })];

    expect(modelOf(anonymousSucceeds, [declared('Browse', 'GET /products')], { visitor: 'anonymous' }).actions[0]?.accessSignal).toBe('openWithoutToken');
    // A route declared authenticated that a caller without a token passes is the leak, not a question.
    expect(modelOf(anonymousSucceeds, [declared('Browse', 'GET /products', 'authenticated')], { visitor: 'anonymous' }).actions[0]?.accessSignal).toBe('openWithoutToken');
    expect(modelOf(anonymousSucceeds, [declared('Browse', 'GET /products', 'login')], { visitor: 'anonymous' }).actions[0]?.accessSignal).toBeUndefined();
    expect(modelOf(anonymousSucceeds, [declared('Browse', 'GET /products', 'public')], { visitor: 'anonymous' }).actions[0]?.accessSignal).toBeUndefined();
    expect(modelOf(anonymousSucceeds, [declared('Browse', 'GET /products')], { visitor: 'human' }).actions[0]?.accessSignal).toBeUndefined();
  });

  it('keeps the route that triggers a use case: what another service of the application calls', () => {
    const model = modelOf([scenario({ actors: ['alice'], actions: ['Browse'], outcomes: ['200'] })], [declared('Browse', 'GET /products')]);

    expect(model.actions[0]?.routes).toEqual([{ method: 'GET', path: '/products' }]);
  });

  it('keeps the template of today on an action that declares no access', () => {
    const model = modelOf([scenario({ actors: ['alice'], actions: ['Read'], outcomes: ['401'] })], [declared('Read', 'GET /me')]);
    const cases = casesOf(model.actions[0]);

    expect(cases['unauthenticated']).toMatchObject({ applies: true, covered: true });
    expect(cases['credentialsRefused']).toBeUndefined();
  });
});

describe('buildReportModel — a business refusal', () => {
  it('shows a 422 as a business refusal covered, out of the score', () => {
    const model = buildReportModel(
      resultOf([
        scenario({ actors: ['alice'], actions: ['Place an order'], outcomes: ['201'] }),
        scenario({ actors: ['alice'], actions: ['Place an order'], outcomes: ['422'], line: 2 }),
      ], [{ name: 'placeOrder', description: 'Place an order', routes: [] }] as unknown as CheckResult['actions']),
    );
    const refusal = model.actions[0]?.cases.find((entry) => entry.kind === 'businessRefusal');

    expect(refusal).toMatchObject({ expected: false, covered: true, outcomes: ['422'] });
    expect(model.scenarios.find((entry) => entry.line === 2)?.cases).toEqual(['businessRefusal']);
    expect(model.synthesis.score?.coveredCases).toBe(1);
  });
});

describe('buildReportModel — the cases a run proves', () => {
  const placed = scenario({ actors: ['alice'], actions: ['Place an order'], outcomes: ['201'], scenario: 'placed', line: 1 });
  const refused = scenario({ actors: ['bob'], actions: ['Place an order'], outcomes: ['403'], scenario: 'refused', line: 2 });
  const runOf = (played: ScenarioModel, status: ScenarioRun['status']): ScenarioRun =>
    ({ feature: played.feature, scenario: played.scenario, line: played.line, status, durationMs: 1 }) as ScenarioRun;
  const casesOf = (runs?: ScenarioRun[]) => {
    const entry = buildReportModel(resultOf([placed, refused]), { runs }).actions[0]!;
    return Object.fromEntries(entry.cases.map((c) => [c.kind, c]));
  };

  it('counts a case written without a run, as check always did', () => {
    expect(casesOf()['forbidden']).toMatchObject({ covered: true, written: true });
    expect(casesOf()['forbidden']?.proof).toBeUndefined();
  });

  it('covers a case only when a scenario that targets it played and passed', () => {
    const cases = casesOf([runOf(placed, 'passed'), runOf(refused, 'failed')]);

    expect(cases['nominal']).toMatchObject({ covered: true, written: true, proof: 'proven' });
    // A scenario that failed covered its case in older versions: it no longer does.
    expect(cases['forbidden']).toMatchObject({ covered: false, written: true, proof: 'failed' });
  });

  it('keeps a 400 written but not played out of the checklist, never a case owed', () => {
    const refused = scenario({ actors: ['alice'], actions: ['Place an order'], outcomes: ['400'], scenario: 'refused', line: 3 });
    const entry = buildReportModel(resultOf([placed, refused]), { runs: [runOf(placed, 'passed')] }).actions[0]!;

    expect(entry.cases.find((c) => c.kind === 'badRequest')).toMatchObject({ expected: false, covered: false, proof: 'notPlayed' });
  });

  it('tells a case written but not played on the stack of the run', () => {
    const cases = casesOf([runOf(placed, 'passed')]);

    expect(cases['forbidden']).toMatchObject({ covered: false, written: true, proof: 'notPlayed' });
    expect(cases['unauthenticated']).toMatchObject({ covered: false, written: false });
  });
});

describe('buildReportModel — the cases each stack proves', () => {
  it('counts the same expected cases on every stack, each proved by its own runs', () => {
    const placed = scenario({ actors: ['alice'], actions: ['Place an order'], outcomes: ['201'], scenario: 'placed', line: 1 });
    const refused = scenario({ actors: ['bob'], actions: ['Place an order'], outcomes: ['403'], scenario: 'refused', line: 2 });
    const on = (played: ScenarioModel, stack: string): ScenarioRun =>
      ({ feature: played.feature, scenario: played.scenario, line: played.line, status: 'passed', durationMs: 1, stack }) as ScenarioRun;

    const model = buildReportModel(resultOf([placed, refused]), { runs: [on(placed, 'mysql'), on(refused, 'mysql'), on(placed, 'postgres')] });

    expect(model.execution?.matrix?.coverage).toEqual({ mysql: { covered: 2, total: 4 }, postgres: { covered: 1, total: 4 } });
  });

  // The total does not shrink with the stack, and the cases of a use case of the screen are cases like any other: a
  // restricted one owes its nominal case, the signed-out one and the forbidden one, three on each stack.
  it('counts on every stack the cases of a use case of the screen', () => {
    const cancelOrder = { name: 'cancelOrder', description: 'Cancel an order', routes: [], ui: { access: 'restricted', pages: ['OrderPage'] } };
    const cancelled = scenario({ actors: ['customer'], actions: ['Cancel an order'], scenario: 'cancelled', line: 1 });
    const on = (stack: string, status: ScenarioRun['status']): ScenarioRun =>
      ({ feature: cancelled.feature, scenario: cancelled.scenario, line: cancelled.line, status, durationMs: 1, stack }) as ScenarioRun;

    const model = buildReportModel(resultOf([cancelled], [cancelOrder] as unknown as CheckResult['actions']), { runs: [on('chromium', 'passed'), on('firefox', 'failed')] });

    expect(model.execution?.matrix?.coverage).toEqual({ chromium: { covered: 1, total: 3 }, firefox: { covered: 0, total: 3 } });
  });
});

describe('buildReportModel — the routes the suite plays', () => {
  it('counts as written only the routes of an action a scenario performs', () => {
    const result = resultOf(
      [scenario({ actors: ['alice'], actions: ['Place an order'], outcomes: ['201'] })],
      [
        { name: 'placeOrder', description: 'Place an order', routes: [{ method: 'POST', path: '/orders' }] },
        { name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/orders/:id' }] },
      ] as unknown as CheckResult['actions'],
    );
    const http = { routes: [{ method: 'POST', path: '/orders' }, { method: 'GET', path: '/orders/{orderId}' }], exclude: [] };

    expect(buildReportModel(result, { http }).http).toMatchObject({ total: 2, covered: 1, written: 1, orphans: [] });
  });

  it('attaches a route as soon as a use case declares it, a scenario playing that use case or not', () => {
    const result = resultOf(
      [scenario({ actors: ['alice'], actions: ['Place an order'], outcomes: ['201'] })],
      [
        { name: 'placeOrder', description: 'Place an order', routes: [{ method: 'POST', path: '/orders' }] },
        { name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/orders/:id' }] },
      ] as unknown as CheckResult['actions'],
    );
    const http = { routes: [{ method: 'POST', path: '/orders' }, { method: 'GET', path: '/orders/{orderId}' }, { method: 'DELETE', path: '/orders/{orderId}' }], exclude: [] };
    const coverage = buildReportModel(result, { http }).http;

    expect(coverage).toMatchObject({ total: 3, covered: 1, attached: 2, written: 1, withoutScenario: 1 });
    expect(coverage?.untested).toEqual([{ method: 'DELETE', path: '/orders/{orderId}' }]);
  });

  it('covers a route only when the scenario that plays its use case passed and called it, a way of it counting for it', () => {
    const feature = 'test/integration/features/order/x.feature';
    const playing = scenario({ line: 3, key: scenarioKey(feature, 3, 'un scénario'), actors: ['alice'], actions: ['Read an order'], outcomes: ['200'] });
    const classic = scenario({ line: 9, key: scenarioKey(feature, 9, 'un autre') });
    const result = resultOf([playing, classic], [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/orders/:id' }] }] as unknown as CheckResult['actions']);
    const http = { routes: [{ method: 'GET', path: '/orders/{orderId}' }], exclude: [] };
    const call = { method: 'GET', path: '/orders/o1' };
    const run = (scenarioName: string, line: number, sutCalls: { method: string; path: string }[]): ScenarioRun => ({ feature, scenario: scenarioName, line, status: 'passed', durationMs: 1, sutCalls });

    expect(buildReportModel(result, { http, runs: [run('un scénario', 3, []), run('un autre', 9, [call])] }).http).toMatchObject({ covered: 0, written: 1 });
    expect(buildReportModel(result, { http, runs: [run('un scénario · via the Tâches tab', 3, [call])] }).http).toMatchObject({ covered: 1, written: 1 });
  });
});

describe('buildReportModel — a checklist per trigger of a use case', () => {
  const listOrders = {
    name: 'listOrders',
    description: 'List the orders',
    access: 'authenticated' as HttpAccess,
    routes: [
      { method: 'GET', path: '/v1/orders' },
      { method: 'GET', path: '/v2/orders' },
    ],
    triggers: [
      { name: 'v1', routes: [{ method: 'GET', path: '/v1/orders' }], access: 'authenticated' as HttpAccess },
      { name: 'v2', routes: [{ method: 'GET', path: '/v2/orders' }], access: 'authenticated' as HttpAccess },
    ],
  };
  const lists = (trigger: string, outcome: string, line: number, way?: string) =>
    scenario({
      actors: ['customer'],
      actions: ['List the orders'],
      outcomes: [outcome],
      scenario: `lists ${line}`,
      line,
      triggerChoices: [{ action: 'List the orders', trigger, ...(way === undefined ? {} : { way }) }],
    });
  const entryOf = (models: ScenarioModel[], runs?: ScenarioRun[]) =>
    buildReportModel(resultOf(models, [listOrders]), { runs }).actions.find((action) => action.name === 'List the orders')!;
  const caseOf = (models: ScenarioModel[], trigger: string, kind: string, runs?: ScenarioRun[]) =>
    entryOf(models, runs).cases.find((entry) => entry.trigger === trigger && entry.kind === kind);

  it('says the way of doing the run did not replay, though it played the scenario that way replays', () => {
    const throughTheMenu = lists('v2', '200', 3, 'by the menu');
    const ownRun: ScenarioRun = { feature: throughTheMenu.feature, scenario: throughTheMenu.scenario, line: throughTheMenu.line, status: 'passed', durationMs: 1 };

    expect(entryOf([throughTheMenu], [ownRun]).rights).toEqual([
      { actor: 'customer', grant: 'unproven', reason: null, expected: { grant: 'allowed', reason: null }, unproven: 'notPlayedThrough', notPlayedThrough: ['by the menu'] },
    ]);
  });

  it('proves the right a way of doing played by the run of that way, though the scenario run without it failed', () => {
    const throughTheMenu = lists('v2', '200', 3, 'by the menu');
    const ownRun: ScenarioRun = { feature: throughTheMenu.feature, scenario: throughTheMenu.scenario, line: throughTheMenu.line, status: 'failed', durationMs: 1 };
    const wayRun: ScenarioRun = { ...ownRun, scenario: variantName(throughTheMenu.scenario, 'by the menu'), status: 'passed' };

    expect(entryOf([throughTheMenu], [ownRun, wayRun]).rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
  });

  it('gives each trigger its own expected cases, the use case holding them all', () => {
    const entry = entryOf([lists('v2', '200', 1)]);

    expect(entry.cases.filter((entry) => entry.expected).map((entry) => `${entry.trigger} ${entry.kind}`)).toEqual([
      'v1 nominal',
      'v1 unauthenticated',
      'v1 forbidden',
      'v1 notFound',
      'v2 nominal',
      'v2 unauthenticated',
      'v2 forbidden',
      'v2 notFound',
    ]);
  });

  it('covers a case on the trigger the scenario played, never on another', () => {
    expect(caseOf([lists('v2', '200', 1)], 'v2', 'nominal')).toMatchObject({ covered: true, scenarios: 1 });
    expect(caseOf([lists('v2', '200', 1)], 'v1', 'nominal')).toMatchObject({ covered: false, scenarios: 0 });
  });

  it('covers the trigger of a way of doing by the run that replayed the scenario with it', () => {
    const played = lists('v2', '200', 1);
    const replayed = lists('v1', '200', 1, 'the old API');
    const model = { ...played, triggerChoices: [...played.triggerChoices!, ...replayed.triggerChoices!] };
    const runOf = (name: string, status: ScenarioRun['status']): ScenarioRun =>
      ({ feature: model.feature, scenario: name, line: model.line, status, durationMs: 1 }) as ScenarioRun;
    const runs = [runOf(model.scenario, 'passed'), runOf(`${model.scenario} · via the old API`, 'passed')];

    expect(caseOf([model], 'v2', 'nominal', runs)).toMatchObject({ covered: true, proof: 'proven' });
    expect(caseOf([model], 'v1', 'nominal', runs)).toMatchObject({ covered: true, proof: 'proven' });
    expect(caseOf([model], 'v1', 'nominal', [runOf(model.scenario, 'passed')])).toMatchObject({ covered: false, proof: 'notPlayed' });
  });

  it('names the way a case is written through when the run played its scenario, but not through that way', () => {
    const played = lists('v2', '200', 1);
    const replayed = lists('v1', '200', 1, 'the old API');
    const model = { ...played, triggerChoices: [...played.triggerChoices!, ...replayed.triggerChoices!] };
    const runOf = (name: string): ScenarioRun => ({ feature: model.feature, scenario: name, line: model.line, status: 'passed', durationMs: 1 }) as ScenarioRun;

    expect(caseOf([model], 'v1', 'nominal', [runOf(model.scenario)])).toMatchObject({ proof: 'notPlayed', notPlayedThrough: ['the old API'] });
    expect(caseOf([model], 'v1', 'nominal', [runOf('another scenario')])).not.toHaveProperty('notPlayedThrough');
    expect(caseOf([model], 'v2', 'nominal', [runOf('another scenario')])).not.toHaveProperty('notPlayedThrough');
  });

  // What is missing is put down to a way only when the scenario was played: one that did not run at all leaves the case
  // not played, whatever way another scenario of the case went without.
  it('names no way when another scenario of the case did not run at all', () => {
    const played = lists('v2', '200', 1);
    const replayed = lists('v1', '200', 1, 'the old API');
    const model = { ...played, triggerChoices: [...played.triggerChoices!, ...replayed.triggerChoices!] };
    const neverRun = lists('v1', '200', 5);
    const runOf = (name: string): ScenarioRun => ({ feature: model.feature, scenario: name, line: model.line, status: 'passed', durationMs: 1 }) as ScenarioRun;

    const nominal = caseOf([model, neverRun], 'v1', 'nominal', [runOf(model.scenario)]);

    expect(nominal).toMatchObject({ proof: 'notPlayed', scenarios: 2 });
    expect(nominal).not.toHaveProperty('notPlayedThrough');
  });

  it('counts apart, in the score, the cases not played only for want of their way', () => {
    const played = lists('v2', '200', 1);
    const replayed = lists('v1', '200', 1, 'the old API');
    const model = { ...played, triggerChoices: [...played.triggerChoices!, ...replayed.triggerChoices!] };
    const never = lists('v2', '403', 2);
    const runs = [{ feature: model.feature, scenario: model.scenario, line: model.line, status: 'passed', durationMs: 1 } as ScenarioRun];

    expect(buildReportModel(resultOf([model, never], [{ ...listOrders, access: 'restricted' as HttpAccess, triggers: listOrders.triggers.map((trigger) => ({ ...trigger, access: 'restricted' as HttpAccess })) }]), { runs }).synthesis.score).toMatchObject({ notPlayedCases: 2, notPlayedThroughWayCases: 1 });
  });

  it('asks whether a trigger declared authenticated asks for a right once it refused a signed-in caller, whatever the access of the others', () => {
    const mixed = { ...listOrders, access: undefined, triggers: [{ ...listOrders.triggers[0]!, access: 'authenticated' as HttpAccess }, { ...listOrders.triggers[1]!, access: 'restricted' as HttpAccess }] };

    expect(buildReportModel(resultOf([lists('v1', '403', 1)], [mixed])).actions[0]).toMatchObject({
      accessSignal: 'forbiddenOnAuthenticated',
      accessTrigger: { name: 'v1', routes: ['GET /v1/orders'] },
    });
    expect(buildReportModel(resultOf([lists('v2', '403', 1)], [mixed])).actions[0]?.accessSignal).toBeUndefined();
  });

  describe('an access judged on the trigger that answered', () => {
    const publicAndSignedIn = { ...listOrders, access: undefined, triggers: [{ ...listOrders.triggers[0]!, access: 'public' as HttpAccess }, { ...listOrders.triggers[1]!, access: 'authenticated' as HttpAccess }] };
    const visitorLists = (trigger: string, outcome: string) =>
      scenario({ actors: ['visitor'], actions: ['List the orders'], outcomes: [outcome], triggerChoices: [{ action: 'List the orders', trigger }] });
    const built = (models: ScenarioModel[]) => buildReportModel({ ...resultOf(models, [publicAndSignedIn]), actorKinds: { visitor: 'anonymous' } } as unknown as CheckResult);

    it('asks nothing of a caller without a token let through a public trigger, and asks of one let through an authenticated trigger, naming it', () => {
      expect(built([visitorLists('v1', '200')]).actions[0]?.accessSignal).toBeUndefined();
      expect(built([visitorLists('v2', '200')]).actions[0]).toMatchObject({ accessSignal: 'openWithoutToken', accessTrigger: { name: 'v2', routes: ['GET /v2/orders'] } });
    });

    it('keeps the right a human actor presenting nothing earned through the public trigger, the reserved one alone crediting nothing', () => {
      const ninaLists = (trigger: string) =>
        scenario({ scenario: `nina lists through ${trigger}`, actors: ['nina'], actions: ['List the orders'], outcomes: ['200'], triggerChoices: [{ action: 'List the orders', trigger }] });
      const run = (model: ScenarioModel): ScenarioRun => ({ feature: model.feature, scenario: model.scenario, line: model.line, status: 'passed', durationMs: 1, acts: [{ actor: 'nina', authenticated: false }] });
      const throughPublic = ninaLists('v1');
      const throughReserved = ninaLists('v2');
      const judged = (models: ScenarioModel[]) =>
        buildReportModel({ ...resultOf(models, [publicAndSignedIn]), actorKinds: { nina: 'human' } } as unknown as CheckResult, { runs: models.map(run) }).actions[0];

      expect(judged([throughPublic])?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(judged([throughPublic])?.accessSignal).toBeUndefined();
      expect(judged([throughReserved])?.rights).toEqual([{ actor: 'nina', grant: 'unknown', reason: null }]);
      expect(judged([throughReserved])?.accessSignal).toBe('openWithoutToken');
    });

    it('keeps the right of a scenario that took both doors through the public one, and asks about the reserved one it got through', () => {
      const bothDoors = scenario({
        scenario: 'nina lists through both',
        actors: ['nina'],
        actions: ['List the orders'],
        outcomes: ['200'],
        triggerChoices: [{ action: 'List the orders', trigger: 'v1' }, { action: 'List the orders', trigger: 'v2' }],
      });
      const run: ScenarioRun = { feature: bothDoors.feature, scenario: bothDoors.scenario, line: bothDoors.line, status: 'passed', durationMs: 1, acts: [{ actor: 'nina', authenticated: false }] };

      const entry = buildReportModel({ ...resultOf([bothDoors], [publicAndSignedIn]), actorKinds: { nina: 'human' } } as unknown as CheckResult, { runs: [run] }).actions[0];

      expect(entry?.rights).toEqual([{ actor: 'nina', grant: 'allowed', reason: null }]);
      expect(entry).toMatchObject({ accessSignal: 'openWithoutToken', accessTrigger: { name: 'v2' } });
    });

    it('asks whether a public trigger wants a token once it answered 401, never for the 401 of an authenticated trigger', () => {
      expect(built([visitorLists('v1', '401')]).actions[0]).toMatchObject({ accessSignal: 'unauthenticatedOnPublic', accessTrigger: { name: 'v1', routes: ['GET /v1/orders'] } });
      expect(built([visitorLists('v2', '401')]).actions[0]?.accessSignal).toBeUndefined();
    });

    it('names in the questions of the home the trigger a doubtful access was seen on', () => {
      expect(built([visitorLists('v2', '200')]).synthesis.questions).toContainEqual({
        action: 'List the orders',
        kind: 'access',
        signal: 'openWithoutToken',
        trigger: { name: 'v2', routes: ['GET /v2/orders'] },
      });
    });
  });

  it('lists each route of the use case once, whichever trigger declares it (d23)', () => {
    expect(entryOf([lists('v2', '200', 1)]).routes).toEqual([
      { method: 'GET', path: '/v1/orders' },
      { method: 'GET', path: '/v2/orders' },
    ]);
  });

  it('keeps a use case of one endpoint without trigger on its cases', () => {
    const model = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Read an order'], outcomes: ['200'] })]));

    expect(model.actions[0]?.cases.every((entry) => entry.trigger === undefined)).toBe(true);
  });
});

describe('buildReportModel — the routes of each domain of features/', () => {
  const routes = [
    { method: 'GET', path: '/v1/stock-alerts', tag: 'stock-alerts' },
    { method: 'GET', path: '/v1/promotions', tag: 'summer-sale' },
  ];
  const models = [
    scenario({ feature: 'features/stockAlerts/a.feature', actors: ['customer'], actions: ['List the stock alerts'] }),
    scenario({ feature: 'features/promotions/b.feature', actors: ['customer'], actions: ['Read the promotions'] }),
  ];
  const actions = [{ name: 'listStockAlerts', description: 'List the stock alerts', routes: [{ method: 'GET', path: '/v1/stock-alerts' }], domain: 'stockAlerts' }];

  it('associates each domain with the tag of its name, and leaves the others without routes', () => {
    const model = buildReportModel(resultOf(models, actions), { http: { routes } });

    expect(model.domainCoverage?.perDomain).toEqual([{ domain: 'stockAlerts', tags: ['stock-alerts'], covered: 1, total: 1, percent: 100 }]);
    expect(model.domainCoverage?.unclaimedTags).toEqual(['summer-sale']);
  });

  it('takes the tags a domain declares in domainTags', () => {
    const model = buildReportModel(resultOf(models, actions), { http: { routes, domainTags: { promotions: ['summer-sale'] } } });

    expect(model.domainCoverage?.perDomain.map((domain) => domain.domain).sort()).toEqual(['promotions', 'stockAlerts']);
  });

  it('names the key of domainTags that is no domain, its tags left without one, and the domain it most likely meant', () => {
    const model = buildReportModel(resultOf(models, actions), { http: { routes, domainTags: { promotion: ['summer-sale'] } } });

    expect(model.domainCoverage?.unknownTagKeys).toEqual([{ key: 'promotion', tags: ['summer-sale'], closest: 'promotions' }]);
    expect(buildReportModel(resultOf(models, actions), { http: { routes, domainTags: { promotions: ['summer-sale'] } } }).domainCoverage?.unknownTagKeys).toEqual([]);
  });
});

describe('buildReportModel — the incomplete scenarios', () => {
  const feature = 'test/integration/features/order/x.feature';
  const classic = scenario({
    line: 3,
    key: scenarioKey(feature, 3, 'un scénario'),
    gherkin: [
      { text: 'the order "o1" exists', role: 'context', semantic: false, line: 4 },
      { text: 'the owner gets the receipt', role: 'outcome', semantic: false, line: 6 },
    ],
  });
  const undefinedThen = { occurrence: { text: 'the owner gets the receipt', role: 'outcome', feature, scenario: 'un scénario', line: 6, scenarioLine: 3, key: classic.key }, unknownTypes: [] };

  it('tells, without a run, the classic steps and those without definition, each at its line', () => {
    const model = buildReportModel({ ...resultOf([classic]), unmatched: [undefinedThen] } as unknown as CheckResult);

    expect(model.incompleteness).toEqual({
      measuredWithRun: false,
      total: 1,
      complete: 0,
      semantic: 0,
      counts: { noUseCase: 0, classicGiven: 1, classicThen: 0, undefinedStep: 1, severalActs: 0, unassertedEffect: 0, uncalledMock: 0, missedOutage: 0, unmockedQuery: 0, earlyEmptiness: 0 },
      scenarios: [
        {
          key: classic.key,
          problems: [
            { kind: 'classicGiven', line: 4, text: 'the order "o1" exists' },
            { kind: 'undefinedStep', line: 6, text: 'the owner gets the receipt' },
          ],
        },
      ],
    });
  });

  it('adds, with a run, the mocks it posed and never called', () => {
    const run: ScenarioRun = { feature, scenario: 'un scénario', line: 3, status: 'passed', durationMs: 1, uncalledStubs: ['accounts GET /orders'] };
    const model = buildReportModel(resultOf([{ ...classic, gherkin: [] }]), { runs: [run] });

    expect(model.incompleteness.measuredWithRun).toBe(true);
    expect(model.incompleteness.scenarios).toEqual([{ key: classic.key, problems: [{ kind: 'uncalledMock', line: 3, detail: 'accounts GET /orders' }] }]);
  });
});

describe('buildReportModel — the requests of a draft', () => {
  const feature = 'test/integration/features/order/x.feature';
  const draft = scenario({
    line: 3,
    key: scenarioKey(feature, 3, 'un scénario'),
    gherkin: [{ text: 'a client calls GET /v1/order/o1', role: 'action', semantic: false, line: 5 }],
  });
  const declared = [{ name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }] }] as unknown as CheckResult['actions'];
  const run: ScenarioRun = { feature, scenario: 'un scénario', line: 3, status: 'passed', durationMs: 1, sutCalls: [{ method: 'GET', path: '/v1/order/o1' }] };

  it('gives a scenario without use case the requests its run sent, each with the use case of its route', () => {
    const model = buildReportModel(resultOf([draft], declared), { runs: [run] });

    expect(model.incompleteness.scenarios[0]?.requests).toEqual([{ method: 'GET', path: '/v1/order/o1', useCase: 'Read an order' }]);
  });

  it('gives no requests to a scenario that plays its use case', () => {
    const played = scenario({ ...draft, actions: ['Read an order'], gherkin: [{ text: 'the order "o1" exists', role: 'context', semantic: false, line: 4 }] });
    const model = buildReportModel(resultOf([played], declared), { runs: [run] });

    expect(model.incompleteness.scenarios[0]?.requests).toBeUndefined();
  });
});

describe('buildReportModel — a scenario that plays several acts', () => {
  const act = (text: string, line: number) => ({ text, role: 'action', semantic: true, line, operation: 'ActorPerforms' as const });
  const oneAct = scenario({ scenario: 'one act', line: 1, actors: ['customer'], actions: ['Cancel an order'], outcomes: ['200'], gherkin: [act('the customer cancels the order', 3)] });
  const twoActs = scenario({
    scenario: 'two acts',
    line: 10,
    actors: ['customer'],
    actions: ['Cancel an order', 'Read an order'],
    outcomes: ['200', '404'],
    gherkin: [act('the customer cancels the order', 12), act('the customer reads the order', 13)],
  });
  const runOf = (model: ScenarioModel, status: ScenarioRun['status']): ScenarioRun => ({ feature: model.feature, scenario: model.scenario, line: model.line, status, durationMs: 1 });
  const report = () => buildReportModel(resultOf([oneAct, twoActs]), { runs: [runOf(oneAct, 'passed'), runOf(twoActs, 'failed')] });

  it('keeps it among the scenarios of the suite, leaves it out of those of one act, and puts it apart with its acts in order', () => {
    const model = report();

    expect(model.scenarios.map(({ scenario }) => scenario)).toEqual(['one act', 'two acts']);
    expect(model.scenariosWithOneAct.map(({ scenario }) => scenario)).toEqual(['one act']);
    expect(model.scenariosOfSeveralActs.map(({ scenario, playedActs }) => ({ scenario, playedActs }))).toEqual([
      { scenario: 'two acts', playedActs: ['the customer cancels the order', 'the customer reads the order'] },
    ]);
  });

  it('counts it in no use case: neither its scenarios, nor its cases, nor its rights', () => {
    const model = report();
    const readAnOrder = model.actions.find(({ name }) => name === 'Read an order');

    expect(readAnOrder === undefined || readAnOrder.rights.length === 0).toBe(true);
    expect(model.actions.find(({ name }) => name === 'Cancel an order')?.rights).toEqual([{ actor: 'customer', grant: 'allowed', reason: null }]);
  });

  it('keeps it in the verdict of the run and in the total count', () => {
    const model = report();

    expect(model.execution?.summary).toMatchObject({ total: 2, passed: 1, failed: 1 });
    expect(model.corpus.scenarios).toBe(2);
  });

  it('lists in the cards of the ways each run of it, its variants included', () => {
    const paying = { text: 'the customer cancels the order', role: 'action', semantic: true, line: 12, operation: 'ActorPerforms' as const, ways: { step: 'the customer cancels the order', ways: ['', 'by the menu'] } };
    const throughWays = { ...twoActs, gherkin: [paying, act('the customer reads the order', 13)] };
    const variant = { ...runOf(throughWays, 'passed'), scenario: variantName(throughWays.scenario, 'by the menu') };
    const model = buildReportModel(resultOf([oneAct, throughWays]), { runs: [runOf(oneAct, 'passed'), runOf(throughWays, 'passed'), variant] });

    expect(model.ways[0]?.ways.map(({ way, runs }) => ({ way, scenarios: runs.map(({ scenario }) => scenario) }))).toEqual([
      { way: '', scenarios: ['two acts'] },
      { way: 'by the menu', scenarios: ['two acts'] },
    ]);
  });

  it('counts each scenario of a front, whose When are gestures', () => {
    const front = buildReportModel({ ...resultOf([oneAct, twoActs]), pages: [{ kind: 'page', route: '/orders' }] } as unknown as CheckResult);

    expect(front.scenariosWithOneAct).toHaveLength(2);
    expect(front.scenariosOfSeveralActs).toEqual([]);
  });
});

describe('buildReportModel — the routes a front seeks', () => {
  it('expects no route when the reading of the routes says none was looked for, and covers no route then', () => {
    const unsought = buildReportModel(resultOf([]), { http: { unsought: true } });

    expect(unsought.routesUnsought).toBe(true);
    expect(unsought.http).toBeNull();
  });

  it('expects routes when they were read, or when the reading says nothing, as a model frozen before it did', () => {
    expect(buildReportModel(resultOf([]), { http: { routes: [] } }).routesUnsought).toBeUndefined();
    expect(buildReportModel(resultOf([])).routesUnsought).toBeUndefined();
  });
});
