import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../../src/vocabulary/scenario-identity';
import type { StepOccurrence } from '../../../../src/analysis/sources/feature-corpus';
import type { StepDeclaration } from '../../../../src/analysis/declarations/step-declarations';
import { buildMatrix, cellKey, formatMatrix } from '../../../../src/model/judgements/project/matrix';
import { actorContextOf, buildModels } from '../../../../src/model/scenario-model';
import { CATALOGS, createTranslator } from '../../../../src/i18n';

const fr = createTranslator(CATALOGS.fr, 'fr');

// `(a )` makes the article optional, so one definition covers both « a customer calls… » and « Alice calls… ».
const CALL: StepDeclaration = {
  pattern: '(a ){actor} calls {verb} {action}',
  source: 'appel',
  role: 'action',
  operation: 'ActorPerforms',
  file: 'steps/api.steps.ts',
  line: 3,
};

const REACHABLE: StepDeclaration = {
  pattern: 'the {actor} can reach the head office',
  source: 'the {actor} can reach the head office',
  role: 'context',
  operation: 'ActorHasAccessToScope',
  scopeLabel: 'the head office',
  file: 'steps/api.steps.ts',
  line: 1,
};

const STATUS: StepDeclaration = {
  pattern: 'the response status is {outcome}',
  source: 'statut',
  role: 'outcome',
  operation: 'Result',
  file: 'steps/api.steps.ts',
  line: 9,
};

const PRESENTATION: StepDeclaration = {
  pattern: '{actorName} is a {actorType}',
  source: 'présentation',
  role: 'context',
  operation: 'ActorIs',
  file: 'steps/api.steps.ts',
  line: 15,
};

/** Without the project's declared types no expression compiles. */
const TYPES = [
  { name: 'verb', regexp: 'GET|POST|DELETE' },
  { name: 'action', regexp: '\\S+' },
  { name: 'outcome', regexp: '\\d+' },
];

const ACTORS = ['customer', 'merchandiser', 'cron'];

const step = (text: string, scenario: string, role: StepOccurrence['role']): StepOccurrence => ({
  text,
  role,
  feature: 'features/order.feature',
  scenario,
  line: 1,
  scenarioLine: 1,
  key: scenarioKey('features/order.feature', 1, scenario),
});

const CORPUS = [
  step('a customer calls GET /v1/order', 'Lecture client', 'action'),
  step('the response status is 200', 'Lecture client', 'outcome'),
  step('a merchandiser calls DELETE /v1/order', 'Suppression merchandiser', 'action'),
  step('the response status is 200', 'Suppression merchandiser', 'outcome'),
  step('a customer calls DELETE /v1/order', 'Suppression refusée', 'action'),
  step('the response status is 403', 'Suppression refusée', 'outcome'),
];

describe('buildModels', () => {
  it('keeps the action description rather than the route', () => {
    const namedAction: StepDeclaration = {
      pattern: '(a ){actor} opens a session on {action}',
      source: 'session',
      role: 'action',
      operation: 'ActorPerforms',
      performs: 'openSession',
      file: 'steps/api.steps.ts',
      line: 30,
    };

    const models = buildModels(
      [namedAction, STATUS],
      [
        step('a customer opens a session on /v1/shipments/new', 'Ouverture', 'action'),
        step('the response status is 200', 'Ouverture', 'outcome'),
      ],
      TYPES,
      ACTORS,
      [{ name: 'openSession', description: 'Open a shipment', routes: [] }],
    );

    expect(models[0]).toMatchObject({
      actors: ['customer'],
      actions: ['Open a shipment'],
      outcomes: ['200'],
    });
  });

  // No guessing: a definition triggering an action unknown to the analysis keeps what the phrase gives.
  it('keeps the route when the action was not read', () => {
    const namedAction: StepDeclaration = {
      pattern: '(a ){actor} opens a session on {action}',
      source: 'session',
      role: 'action',
      operation: 'ActorPerforms',
      performs: 'inconnue',
      file: 'steps/api.steps.ts',
      line: 30,
    };

    const models = buildModels(
      [namedAction],
      [step('a customer opens a session on /v1/order', 'Ouverture', 'action')],
      TYPES,
      ACTORS,
      [],
    );

    expect(models[0]).toMatchObject({ actions: ['/v1/order'] });
  });
  // Otherwise the matrix would open one column per first name and stop comparing like with like.
  it('counts a named actor as its type when the scenario established it', () => {
    const models = buildModels(
      [PRESENTATION, CALL, STATUS],
      [
        step('Alice is a customer', 'Lecture', 'context'),
        step('Alice calls GET /v1/order', 'Lecture', 'action'),
        step('the response status is 200', 'Lecture', 'outcome'),
      ],
      TYPES,
      ['customer', 'merchandiser'],
    );

    expect(models[0]).toMatchObject({ actors: ['customer'], actions: ['GET /v1/order'] });
  });

  // The runtime tells them apart (one yields a name, the other an actor); the model does not.
  it('reads both {actor} and {actorName} as naming the actor', () => {
    const byActor: StepDeclaration = { ...PRESENTATION, pattern: '{actor} is a {actorType}' };
    const models = buildModels(
      [byActor, CALL],
      [
        step('Alice is a customer', 'Lecture', 'context'),
        step('Alice calls GET /v1/order', 'Lecture', 'action'),
      ],
      TYPES,
      ['customer'],
    );

    expect(models[0]).toMatchObject({ actors: ['customer'] });
  });

  // The literal role array makes them coincide, whatever the wording.
  it('makes two phrases converge on the same role context', () => {
    const sharingRole = (pattern: string): StepDeclaration => ({
      pattern,
      source: pattern,
      role: 'context',
      operation: 'ActorHasRoles',
      roleLabels: ['emailUnconfirmed'],
      file: 'steps/api.steps.ts',
      line: 1,
    });

    const models = buildModels(
      [sharingRole('the {actor} has no token'), sharingRole('the {actor} is anonymous'), CALL],
      [
        step('the customer has no token', 'Premier', 'context'),
        step('a customer calls GET /v1/order', 'Premier', 'action'),
        step('the customer is anonymous', 'Second', 'context'),
        step('a customer calls GET /v1/order', 'Second', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(models.map((model) => actorContextOf(model, 'customer'))).toMatchObject([
      { roles: ['emailUnconfirmed'], rolesExplicit: true },
      { roles: ['emailUnconfirmed'], rolesExplicit: true },
    ]);
  });

  // This is what files nominal scenarios under « support ».
  it('applies the actor default role when there is no ActorHasRoles', () => {
    const models = buildModels(
      [CALL],
      [step('a customer calls GET /v1/order', 'S', 'action')],
      TYPES,
      ACTORS,
      [],
      [],
      [],
      [],
      new Map([['customer', ['support']]]),
    );

    expect(actorContextOf(models[0]!, 'customer')).toMatchObject({ roles: ['support'], rolesExplicit: false });
  });

  it('places the resources of a ResourceInScope in the resource scope, not in the access of the actor', () => {
    const placed: StepDeclaration = {
      pattern: 'the order belongs to another',
      source: 'the order belongs to another',
      role: 'context',
      operation: 'ResourceInScope',
      scopeLabel: 'another-customer',
      file: 'steps/api.steps.ts',
      line: 1,
    };

    const models = buildModels(
      [placed, CALL],
      [
        step('the order belongs to another', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(actorContextOf(models[0]!, 'customer')).toMatchObject({ access: [], resourceScope: ['another-customer'], scopeExplicit: true });
  });

  // The phrase of a variable ResourceInScope describes the resource; the relation says the rest.
  it('shows no scope for a ResourceInScope whose scope is a placeholder, and keeps the granted one', () => {
    const placed: StepDeclaration = {
      pattern: 'a pending request {hash:resource} on order {order:scope}',
      source: 'a pending request {hash:resource} on order {order:scope}',
      role: 'context',
      operation: 'ResourceInScope',
      file: 'steps/api.steps.ts',
      line: 1,
    };
    const granted: StepDeclaration = {
      pattern: 'the {actor} has access to order {order:scope}',
      source: 'the {actor} has access to order {order:scope}',
      role: 'context',
      operation: 'ActorHasAccessToScope',
      file: 'steps/api.steps.ts',
      line: 2,
    };

    const models = buildModels(
      [granted, placed, CALL],
      [
        step('the customer has access to order "o-2"', 'S', 'context'),
        step('a pending request "h" on order "o-1"', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(actorContextOf(models[0]!, 'customer')).toMatchObject({ access: ['the {actor} has access to order {order}'], resourceScope: [] });
  });

  it('gives the scope granted by an ActorHasAccessToScope to the access of the actor', () => {

    const models = buildModels(
      [REACHABLE, CALL],
      [
        step('the customer can reach the head office', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(actorContextOf(models[0]!, 'customer')).toMatchObject({ access: ['the head office'], resourceScope: [] });
  });

  it('keeps apart the access of the actor and the place of the resource when a scenario sets both', () => {
    const placed: StepDeclaration = {
      pattern: 'the order is kept in no store',
      source: 'the order is kept in no store',
      role: 'context',
      operation: 'ResourceInScope',
      scopeLabel: 'no store',
      file: 'steps/api.steps.ts',
      line: 2,
    };

    const models = buildModels(
      [REACHABLE, placed, CALL],
      [
        step('the customer can reach the head office', 'S', 'context'),
        step('the order is kept in no store', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(actorContextOf(models[0]!, 'customer')).toMatchObject({ access: ['the head office'], resourceScope: ['no store'], scopeExplicit: true });
  });

  it('grants a scope to the actor its phrase names, never to the actor who calls', () => {

    const models = buildModels(
      [REACHABLE, CALL],
      [
        step('the merchandiser can reach the head office', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(actorContextOf(models[0]!, 'customer')).toMatchObject({ access: [], scopeExplicit: false });
    expect(actorContextOf(models[0]!, 'merchandiser')).toMatchObject({ access: ['the head office'], scopeExplicit: true });
  });

  it('gives each actor their own default roles', () => {
    const models = buildModels(
      [CALL],
      [step('a customer calls GET /v1/order', 'S', 'action'), step('a merchandiser calls GET /v1/order', 'S', 'action')],
      TYPES,
      ACTORS,
      [],
      [],
      [],
      [],
      new Map([['customer', ['support']], ['merchandiser', ['catalogue']]]),
    );

    expect(actorContextOf(models[0]!, 'customer').roles).toEqual(['support']);
    expect(actorContextOf(models[0]!, 'merchandiser').roles).toEqual(['catalogue']);
  });

  // A branch gathers scenarios of different values, so a variable scope shows as its phrase.
  it('shows a variable scope as its phrase, never its value', () => {
    const scoped: StepDeclaration = {
      pattern: '(the ){who:actor} may act in {country:scope}',
      source: 'scoped',
      role: 'context',
      operation: 'ActorHasAccessToScope',
      file: 'steps/api.steps.ts',
      line: 1,
    };

    const models = buildModels(
      [scoped, CALL],
      [
        step('the customer may act in "ES"', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(actorContextOf(models[0]!, 'customer')).toMatchObject({ access: ['{who} may act in {country}'], scopeExplicit: true });
  });

  it('brings up a fact set by ActorProperty, resolved to its label, on the facts axis', () => {
    const prop: StepDeclaration = {
      pattern: 'the {actor} has not completed inscription',
      source: 'prop',
      role: 'context',
      operation: 'ActorProperty',
      propertyRef: 'notCompleted',
      file: 'steps/api.steps.ts',
      line: 1,
    };

    const models = buildModels(
      [prop, CALL],
      [
        step('the customer has not completed inscription', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
      [],
      [],
      [],
      [],
      new Map(),
      [{ name: 'notCompleted', label: 'inscription non terminée' }],
    );

    expect(actorContextOf(models[0]!, 'customer').facts).toEqual(['inscription non terminée']);
  });

  it('brings up a fact declared in place under its own name', () => {
    const prop: StepDeclaration = {
      pattern: 'the {actor} has an unconfirmed email',
      source: 'prop',
      role: 'context',
      operation: 'ActorProperty',
      propertyName: 'unconfirmed email',
      file: 'steps/api.steps.ts',
      line: 1,
    };

    const models = buildModels(
      [prop, CALL],
      [
        step('the customer has an unconfirmed email', 'S', 'context'),
        step('a customer calls GET /v1/order', 'S', 'action'),
      ],
      TYPES,
      ACTORS,
    );

    expect(actorContextOf(models[0]!, 'customer').facts).toEqual(['unconfirmed email']);
  });

  it('keeps the name when no scenario establishes its type', () => {
    const models = buildModels(
      [CALL],
      [step('Alice calls GET /v1/order', 'Lecture', 'action')],
      TYPES,
      ['customer'],
    );

    expect(models[0]).toMatchObject({ actors: ['Alice'] });
  });

  // Two scenarios may use the same first name for different roles.
  it('does not extend the introduction to other scenarios', () => {
    const models = buildModels(
      [PRESENTATION, CALL],
      [
        step('Alice is a customer', 'Premier', 'context'),
        step('Alice calls GET /v1/order', 'Premier', 'action'),
        step('Alice calls GET /v1/order', 'Second', 'action'),
      ],
      TYPES,
      ['customer'],
    );

    expect(models.map((m) => m.actors)).toEqual([['customer'], ['Alice']]);
  });

  it('rebuilds one model per scenario', () => {
    const models = buildModels([CALL, STATUS], CORPUS, TYPES, ACTORS);

    expect(models).toHaveLength(3);
    expect(models[0]).toMatchObject({
      scenario: 'Lecture client',
      actors: ['customer'],
      actions: ['GET /v1/order'],
      outcomes: ['200'],
    });
  });

  // This is what allows enriching two definitions out of a hundred and ninety-one.
  it('ignores steps covered by ordinary definitions', () => {
    const ordinary: StepDeclaration = { ...CALL, operation: undefined, pattern: 'an order exists' };
    const models = buildModels(
      [ordinary, CALL, STATUS],
      [
        step('an order exists', 'Un scénario', 'context'),
        ...CORPUS.slice(0, 2).map((s) => ({ ...s, scenario: 'Un scénario', key: scenarioKey(s.feature, 1, 'Un scénario') })),
      ],
      TYPES,
      ACTORS,
    );

    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({ actors: ['customer'], outcomes: ['200'] });
  });

  it('does not keep the same value twice', () => {
    const models = buildModels([CALL, STATUS], [
      step('a customer calls GET /v1/order', 'S', 'action'),
      step('a customer calls GET /v1/order', 'S', 'action'),
    ]);

    expect(models[0]?.actors).toEqual(['customer']);
  });
});

describe('buildMatrix', () => {
  it('crosses actors and actions, with the observed outcomes', () => {
    const matrix = buildMatrix(buildModels([CALL, STATUS], CORPUS, TYPES, ACTORS));

    expect(matrix.actors).toEqual(['customer', 'merchandiser']);
    expect(matrix.actions).toEqual(['DELETE /v1/order', 'GET /v1/order']);
    expect(matrix.cells.get(cellKey('customer', 'DELETE /v1/order'))).toEqual({
      outcomes: ['403'],
      scenarios: 1,
    });
  });

  // The actor is read by type, whatever the placeholder is named; the action and the outcome by name.
  it('crosses an actor written {who:actor} the same way', () => {
    const namedActorCall: StepDeclaration = { ...CALL, pattern: '(a ){who:actor} calls {verb} {action}', source: 'appel nommé' };

    const matrix = buildMatrix(buildModels([namedActorCall, STATUS], CORPUS, TYPES, ACTORS));

    expect(matrix.actors).toEqual(['customer', 'merchandiser']);
    expect(matrix.cells.get(cellKey('customer', 'DELETE /v1/order'))).toEqual({ outcomes: ['403'], scenarios: 1 });
  });

  // The recipient of a notification, named in a Then, did not approve anything.
  describe('an actor named outside the step that performs the action', () => {
    const NOTIFIED: StepDeclaration = {
      pattern: '(the ){actor} is notified',
      source: 'notifié',
      role: 'outcome',
      operation: 'Fact',
      file: 'steps/api.steps.ts',
      line: 21,
    };
    const NOTIFYING = [
      step('a merchandiser calls DELETE /v1/order', 'Suppression notifiée', 'action'),
      step('the response status is 200', 'Suppression notifiée', 'outcome'),
      step('the customer is notified', 'Suppression notifiée', 'outcome'),
    ];

    it('opens no cell for that actor', () => {
      const matrix = buildMatrix(buildModels([CALL, STATUS, NOTIFIED], NOTIFYING, TYPES, ACTORS));

      expect(matrix.actors).toEqual(['merchandiser']);
      expect(matrix.cells.get(cellKey('customer', 'DELETE /v1/order'))).toBeUndefined();
    });

    it('still counts among the actors of the scenario, for its roles', () => {
      const [model] = buildModels([CALL, STATUS, NOTIFIED], NOTIFYING, TYPES, ACTORS);

      expect(model?.actors).toEqual(['customer', 'merchandiser']);
      expect(model?.performances).toEqual([{ actor: 'merchandiser', action: 'DELETE /v1/order' }]);
    });
  });

  it('attributes each action to its own actor when two actors act in one scenario', () => {
    const matrix = buildMatrix(
      buildModels(
        [CALL, STATUS],
        [
          step('a customer calls GET /v1/order', 'Deux acteurs', 'action'),
          step('a merchandiser calls DELETE /v1/order', 'Deux acteurs', 'action'),
        ],
        TYPES,
        ACTORS,
      ),
    );

    expect([...matrix.cells.keys()].sort()).toEqual([
      cellKey('customer', 'GET /v1/order'),
      cellKey('merchandiser', 'DELETE /v1/order'),
    ]);
  });

  it('attributes an action to the type a named actor was introduced as', () => {
    const [model] = buildModels(
      [PRESENTATION, CALL],
      [step('Alice is a customer', 'Lecture', 'context'), step('Alice calls GET /v1/order', 'Lecture', 'action')],
      TYPES,
      ['customer'],
    );

    expect(model?.performances).toEqual([{ actor: 'customer', action: 'GET /v1/order' }]);
  });

  it('leaves empty the pairs no scenario establishes', () => {
    const matrix = buildMatrix(buildModels([CALL, STATUS], CORPUS, TYPES, ACTORS));

    expect(matrix.cells.get(cellKey('merchandiser', 'GET /v1/order'))).toBeUndefined();
  });

  it('counts the scenarios nothing could be drawn from', () => {
    const matrix = buildMatrix(buildModels([CALL, STATUS], [step('an order exists', 'Muet', 'context')]));

    expect(matrix.unmapped).toBe(1);
  });

  it('does not count as unmapped a scenario of an event tagged with its use case, nor opens an actor column for it', () => {
    const triggered: StepDeclaration = {
      pattern: 'inventory confirms an order:',
      source: 'inventory confirms an order:',
      role: 'action',
      operation: 'EventReceived',
      receives: 'orderConfirmed',
      file: 'steps.ts',
      line: 1,
    };
    const useCases = [{ name: 'notifyOrderConfirmed', description: 'Tell the customer', routes: [], message: 'orderConfirmed' }];
    const events = [{ name: 'orderConfirmed', id: 'OrderConfirmed', topic: 'inventory', line: 1 }];
    const models = buildModels([triggered], [{ ...step('inventory confirms an order:', 'Confirmed', 'action'), useCaseTag: { kind: 'named', name: 'notifyOrderConfirmed', line: 1 } }], [], [], useCases, [], [], [], new Map(), [], events);

    const matrix = buildMatrix(models);

    expect(matrix.unmapped).toBe(0);
    expect(matrix.actors).toEqual([]);
  });
});

describe('formatMatrix', () => {
  it('renders an aligned table', () => {
    const rendered = formatMatrix(buildMatrix(buildModels([CALL, STATUS], CORPUS, TYPES, ACTORS)), fr);

    expect(rendered).toContain('customer  merchandiser');
    expect(rendered).toContain('DELETE /v1/order');
    expect(rendered).toContain('403');
  });

  // Confusing the two would read a coverage map as a security specification.
  it('says what an empty cell means', () => {
    const rendered = formatMatrix(buildMatrix(buildModels([CALL, STATUS], CORPUS, TYPES, ACTORS)), fr);

    expect(rendered).toContain('aucun scénario ne l’établit');
    expect(rendered).toContain('ce n’est pas « interdit »');
  });

  it('says so rather than showing an empty table', () => {
    expect(formatMatrix(buildMatrix([]), fr)).toContain('Aucun use case reconnu');
  });
});
