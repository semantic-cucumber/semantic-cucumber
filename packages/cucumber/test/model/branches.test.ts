import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../src/vocabulary/scenario-identity';
import { branchesPlayedThrough, buildBranches, formatBranches } from '../../src/model/branches';
import type { ScenarioModel } from '../../src/model/scenario-model';
import { actorSetting } from './actor-setting';
import { CATALOGS, createTranslator } from '../../src/i18n';

const fr = createTranslator(CATALOGS.fr, 'fr');

const scenario = (
  scenario: string,
  parts: Partial<ScenarioModel>,
): ScenarioModel => ({
  feature: 'features/shipping.feature',
  scenario,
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
  ...parts,
  key: scenarioKey('features/shipping.feature', 1, scenario),
});

const CORPUS: ScenarioModel[] = [
  scenario('Ouverture nominale', {
    actors: ['customer'],
    actions: ['Open a shipment'],
    outcomes: ['200'],
  }),
  scenario('Compte restreint', {
    actors: ['customer'],
    actions: ['Open a shipment'],
    outcomes: ['403'],
    actorSettings: [actorSetting('customer', { facts: ['account restricted'] })],
  }),
  scenario('Session déjà ouverte', {
    actors: ['customer'],
    actions: ['Open a shipment'],
    outcomes: ['409'],
    actorSettings: [actorSetting('customer', { facts: ['an ongoing shipment on the order'] })],
  }),
];

const SAME_SCOPE_ON_BOTH_SIDES = [
  scenario('Granted the head office', {
    actors: ['customer'],
    actions: ['Open a shipment'],
    outcomes: ['200'],
    actorSettings: [actorSetting('customer', { access: ['the head office'] })],
  }),
  scenario('Placed in the head office', {
    actors: ['customer'],
    actions: ['Open a shipment'],
    outcomes: ['403'],
    resourceScope: ['the head office'],
    resourceScopeExplicit: true,
  }),
];

describe('buildBranches', () => {
  // The branch of an action belongs to whoever performed it, not to every actor named.
  it('opens a branch only for the actor that performed the action', () => {
    const [view] = buildBranches([
      scenario('Approbation notifiée', {
        actors: ['customer', 'merchandiser'],
        actions: ['Approve a shipment request'],
        performances: [{ actor: 'customer', action: 'Approve a shipment request' }],
        outcomes: ['200'],
      }),
    ]);

    expect(view?.branches.map((branch) => branch.actor)).toEqual(['customer']);
  });

  // The matrix answered "200 403 409" and left the question open: why 409? The state answers it.
  it('splits the outcomes by the state in which the action is attempted', () => {
    const [view] = buildBranches(CORPUS);

    expect(view?.action).toBe('Open a shipment');
    expect(view?.branches).toEqual([
      {
        actor: 'customer',
        facts: [],
        roles: [],
        rolesExplicit: false,
        access: [],
        resourceScope: [],
        scopeExplicit: false,
        outcomes: ['200'],
        scenarios: 1,
        played: [{ feature: 'features/shipping.feature', scenario: 'Ouverture nominale', key: scenarioKey('features/shipping.feature', 1, 'Ouverture nominale') }],
        authentications: [],
      },
      {
        actor: 'customer',
        facts: ['account restricted'],
        roles: [],
        rolesExplicit: false,
        access: [],
        resourceScope: [],
        scopeExplicit: false,
        outcomes: ['403'],
        scenarios: 1,
        played: [{ feature: 'features/shipping.feature', scenario: 'Compte restreint', key: scenarioKey('features/shipping.feature', 1, 'Compte restreint') }],
        authentications: [],
      },
      {
        actor: 'customer',
        facts: ['an ongoing shipment on the order'],
        roles: [],
        rolesExplicit: false,
        access: [],
        resourceScope: [],
        scopeExplicit: false,
        outcomes: ['409'],
        scenarios: 1,
        played: [{ feature: 'features/shipping.feature', scenario: 'Session déjà ouverte', key: scenarioKey('features/shipping.feature', 1, 'Session déjà ouverte') }],
        authentications: [],
      },
    ]);
  });

  it('splits the 401s from the same signed-in actor’s responses, naming them by authentication state', () => {
    const [view] = buildBranches([
      scenario('Connecté', { actors: ['stock clerk'], actions: ['Restock the products'], outcomes: ['200'] }),
      scenario('Sans identifiants', { actors: ['stock clerk'], actions: ['Restock the products'], outcomes: ['401'], actorSettings: [actorSetting('stock clerk', { authentications: ['signed out'] })] }),
    ]);

    expect(view?.branches.map((branch) => [branch.authentications, branch.outcomes])).toEqual([
      [[], ['200']],
      [['signed out'], ['401']],
    ]);
  });

  // The 403 of the restricted role forms its own branch instead of polluting the nominal one.
  it('splits a branch per role context and marks the explicit one', () => {
    const [view] = buildBranches([
      scenario('Nominal', {
        actors: ['customer'],
        actions: ['Open a shipment'],
        outcomes: ['200'],
        actorSettings: [actorSetting('customer', { roles: ['account'] })],
      }),
      scenario('Restreint', {
        actors: ['customer'],
        actions: ['Open a shipment'],
        outcomes: ['403'],
        actorSettings: [actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true })],
      }),
    ]);

    expect(view?.branches).toEqual([
      {
        actor: 'customer',
        facts: [],
        roles: ['account'],
        rolesExplicit: false,
        access: [],
        resourceScope: [],
        scopeExplicit: false,
        outcomes: ['200'],
        scenarios: 1,
        played: [{ feature: 'features/shipping.feature', scenario: 'Nominal', key: scenarioKey('features/shipping.feature', 1, 'Nominal') }],
        authentications: [],
      },
      {
        actor: 'customer',
        facts: [],
        roles: ['emailUnconfirmed'],
        rolesExplicit: true,
        access: [],
        resourceScope: [],
        scopeExplicit: false,
        outcomes: ['403'],
        scenarios: 1,
        played: [{ feature: 'features/shipping.feature', scenario: 'Restreint', key: scenarioKey('features/shipping.feature', 1, 'Restreint') }],
        authentications: [],
      },
    ]);
  });

  it('puts the branch in the context of the actor who acts, never in the one another actor of the scenario was given', () => {
    const [view] = buildBranches([
      scenario('Le marchand agit', {
        actors: ['customer', 'merchandiser'],
        actions: ['Open a shipment'],
        performances: [{ actor: 'merchandiser', action: 'Open a shipment' }],
        outcomes: ['200'],
        actorSettings: [
          actorSetting('customer', { roles: ['emailUnconfirmed'], rolesExplicit: true, access: ['another account'], facts: ['account restricted'], authentications: ['no credentials'] }),
          actorSetting('merchandiser', { roles: ['catalogue'], access: ['the head office'] }),
        ],
      }),
    ]);

    expect(view?.branches).toMatchObject([
      { actor: 'merchandiser', roles: ['catalogue'], rolesExplicit: false, access: ['the head office'], resourceScope: [], scopeExplicit: true, facts: [], authentications: [] },
    ]);
  });

  it('keeps in two branches a scope the actor is granted and the same scope a resource is placed in', () => {
    const [view] = buildBranches(SAME_SCOPE_ON_BOTH_SIDES);

    expect(view?.branches.map(({ access, resourceScope, outcomes }) => ({ access, resourceScope, outcomes }))).toEqual([
      { access: ['the head office'], resourceScope: [], outcomes: ['200'] },
      { access: [], resourceScope: ['the head office'], outcomes: ['403'] },
    ]);
  });

  it('groups the scenarios describing the same branch', () => {
    const [view] = buildBranches([
      ...CORPUS,
      scenario('Autre ouverture nominale', {
        actors: ['customer'],
        actions: ['Open a shipment'],
        outcomes: ['200'],
      }),
    ]);

    expect(view?.branches[0]).toMatchObject({ scenarios: 2, outcomes: ['200'] });
  });

  it('tells two actors apart on the same action', () => {
    const [view] = buildBranches([
      ...CORPUS,
      scenario('Merchandiser', {
        actors: ['merchandiser'],
        actions: ['Open a shipment'],
        outcomes: ['200'],
      }),
    ]);

    expect(view?.branches.map((branch) => branch.actor)).toEqual([
      'customer',
      'customer',
      'customer',
      'merchandiser',
    ]);
  });

  it('ignores a scenario whose actor and action are both unrecognized', () => {
    expect(buildBranches([scenario('Rien', { outcomes: ['200'] })])).toEqual([]);
  });
});

describe('the branches of a use case through one of its triggers', () => {
  const through = (name: string, triggers: { action: string; trigger: string }[], outcome: string) =>
    scenario(name, { actors: ['customer'], actions: ['Cancel an order'], outcomes: [outcome], triggerChoices: triggers });
  const MODELS = [
    through('Cancelled by the customer', [{ action: 'Cancel an order', trigger: 'customer' }], '204'),
    through('Cancelled both ways', [{ action: 'Cancel an order', trigger: 'customer' }, { action: 'Cancel an order', trigger: 'admin' }], '409'),
    through('Cancelled by an operator', [{ action: 'Cancel an order', trigger: 'admin' }], '403'),
    through('Cancelled without naming a way', [{ action: 'Place an order', trigger: 'admin' }], '400'),
  ];
  const outcomesThrough = (trigger: string | undefined) =>
    branchesPlayedThrough(MODELS, () => undefined)('Cancel an order', trigger).flatMap((branch) => branch.outcomes);

  it('are those of the scenarios that took that trigger, one that took two counted under both', () => {
    expect(outcomesThrough('customer')).toEqual(['204', '409']);
    expect(outcomesThrough('admin')).toEqual(['403', '409']);
  });

  it('through no trigger are those of the scenarios that named none of this use case, whatever they chose for another', () => {
    expect(outcomesThrough(undefined)).toEqual(['400']);
  });

  it('are none through a trigger no scenario took', () => {
    expect(outcomesThrough('partner')).toEqual([]);
  });

  it('are none for a use case no scenario played', () => {
    expect(branchesPlayedThrough(MODELS, () => undefined)('Refund an order', undefined)).toEqual([]);
  });
});

describe('formatBranches', () => {
  it('puts the nominal case first and says what the dot means', () => {
    const rendered = formatBranches(buildBranches(CORPUS), fr);

    expect(rendered).toContain('Open a shipment');
    expect(rendered).toMatch(/·\s+→ 200/);
    expect(rendered).toMatch(/account restricted\s+→ 403/);
    expect(rendered).toContain('aucune précondition établie');
  });

  // Same rule as the matrix: what the corpus establishes, never what the system allows.
  it('says a missing branch is not a prohibition', () => {
    expect(formatBranches(buildBranches(CORPUS), fr)).toContain('aucun scénario ne l’écrit');
  });

  it('marks the access of the actor and the scope of the resource apart, and says what each mark means', () => {
    const rendered = formatBranches(
      buildBranches(SAME_SCOPE_ON_BOTH_SIDES),
      fr,
    );

    expect(rendered).toMatch(/#the head office\s+→ 200/);
    expect(rendered).toMatch(/~the head office\s+→ 403/);
    expect(rendered).toContain('#  accès accordé à l’acteur');
    expect(rendered).toContain('~  périmètre de la ressource');
  });

  it('says so when the corpus has no named action', () => {

    expect(formatBranches([], fr)).toBe('Aucun use case nommé dans ce corpus.');
  });
});
