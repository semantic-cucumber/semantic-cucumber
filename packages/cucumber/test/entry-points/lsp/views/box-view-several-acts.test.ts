import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { answeredOutcome, boxInputs, boxOutputs, coreLabel, outputsLeftUnchecked, outputsMeasured, severalActsInstead } from '../../../../src/entry-points/lsp/views/box-view';

const translate = createTranslator(CATALOGS.en, 'en');

describe('the Box the editor opens on a scenario that plays several acts', () => {
  it('gives way to its acts in order and the remedy', () => {
    expect(severalActsInstead({ key: 'k', feature: 'f', line: 1, playedActs: ['the customer cancels the order', 'the customer reads the order'] }, translate)).toEqual({
      unavailable:
        'This scenario has 2 Whens:\n1. the customer cancels the order\n2. the customer reads the order\n' +
        'A Box shows a single When: the library cannot attribute this scenario\'s effects to a single When, and it enters no coverage statistic. Keep a single When and turn what the Whens before it set up into a Given.',
    });
  });

  it('gives a front the remedies of a front', () => {
    const view = severalActsInstead({ key: 'k', feature: 'f', line: 1, playedActs: ['the customer adds a lamp', 'the customer opens the cart'] }, translate, true);

    expect(view?.unavailable.endsWith('Put in the use case the gestures that complete it, check what the gestures went to see by reading the screen in a Then, or make a scenario of each When.')).toBe(true);
  });

  it('draws the Box of a scenario of one act', () => {
    expect(severalActsInstead({ key: 'k', feature: 'f', line: 1 }, translate)).toBeUndefined();
  });
});

describe('the label at the core of the editor’s Box', () => {
  it('names the use case a scenario plays, or the message it receives', () => {
    expect(coreLabel({ actions: ['Cancel an order'] }, translate)).toBe('USE CASE');
    expect(coreLabel({ actions: [], events: ['OrderCancelled'] }, translate)).toBe('USE CASE');
  });

  it('names the scenario itself when it plays no use case and receives no message, as the report’s Box does', () => {
    expect(coreLabel({ actions: [] }, translate)).toBe('SCENARIO');
    expect(coreLabel({}, createTranslator(CATALOGS.fr, 'fr'))).toBe('SCÉNARIO');
  });
});

describe('what the editor’s Box gives an output', () => {
  it('counts what a state check read on screen as the output shown, beside what changed', () => {
    const read = { system: 'dom:account::addresses', samples: ['{"text":"Delivery addresses"}'] };
    const changed = { system: 'db:orders.order', samples: ['row'] };

    expect(outputsMeasured({ observedEffects: [changed], screenReads: [read] })).toEqual([changed, read]);
  });
});

describe('what the editor’s Box says of an output no step checked', () => {
  const project = { systems: [] } as never;
  const audit = { system: 'db:audit', samples: [] };

  it('says it not checked in a scenario that passed', () => {
    expect(outputsLeftUnchecked(project, { status: 'passed', silentEffects: [audit] }, translate)).toEqual([
      { name: { text: 'db:audit' }, label: 'not checked', intention: 'unchecked', payloads: [] },
    ]);
  });

  it('shows the address the application called, as the report’s Box does, not the route a mount point shortened it to', () => {
    const sample = JSON.stringify({ method: 'GET', url: 'http://localhost:4200/categories/lamps/products', calledUrl: 'http://localhost:4200/api/catalog/categories/lamps/products' });
    const [card] = outputsLeftUnchecked(project, { status: 'passed', silentEffects: [{ system: 'catalog', samples: [sample] }] }, translate);

    expect(JSON.parse(card!.payloads[0]!)).toEqual({ method: 'GET', url: 'http://localhost:4200/api/catalog/categories/lamps/products' });
  });

  it('says it only observed in a scenario that did not pass: it stopped before the step that would have checked it', () => {
    expect(outputsLeftUnchecked(project, { status: 'failed', silentEffects: [audit] }, translate)).toEqual([
      { name: { text: 'db:audit' }, label: 'observed', intention: 'system', payloads: [] },
    ]);
  });
});

describe('what the editor’s Box says of an expected call to an operation, made and checked by no step', () => {
  const project = { systems: [] } as never;
  const reserving = { key: 'k', feature: 'f', line: 1, effects: [{ system: 'inventory:reservations', family: 'partner', label: 'Reserve the stock of an order', op: 'reserveStock' }] };
  const call = { system: 'inventory:reservations → reserveStock', systemName: 'inventory:reservations:reserveStock', systemKey: 'inventory:reservations', samples: [] };

  it('draws one card, produced and not checked, in a scenario that passed', () => {
    expect(boxOutputs(project, reserving, { status: 'passed', silentEffects: [call] }, translate)).toEqual([
      { name: { text: 'inventory:reservations' }, label: 'not checked', intention: 'unchecked', payloads: [] },
    ]);
  });

  it('keeps on its own card a write no step checked to another table of the database an expected row is in', () => {
    const recording = { key: 'k', feature: 'f', line: 1, stateChanges: [{ system: 'db:orders', family: 'database', label: 'order', key: 'db:orders.order' }] };
    const audit = { system: 'db:orders / db:orders.audit', systemName: 'db:orders.audit', systemKey: 'db:orders', samples: [] };

    expect(boxOutputs(project, recording, { status: 'passed', silentEffects: [audit] }, translate)).toEqual([
      { name: { text: 'db:orders' }, label: 'order', intention: 'system', payloads: [] },
      { name: { text: 'db:orders' }, label: 'not checked', intention: 'unchecked', payloads: [] },
    ]);
  });

  it('draws one card, produced and only observed, in a scenario that stopped before its checks', () => {
    expect(boxOutputs(project, reserving, { status: 'failed', silentEffects: [call] }, translate)).toEqual([
      { name: { text: 'inventory:reservations' }, label: 'observed', intention: 'system', payloads: [] },
    ]);
  });
});

describe('the status the editor’s Box shows on the arrow back to the actor', () => {
  it('is the status the act got, the one expected said beside it when it differs', () => {
    expect(answeredOutcome(['202'], { answeredActs: [{ useCase: 'Place an order', status: 201 }] }, translate)).toEqual({ outcomes: ['201'], expectedOutcome: '202 expected' });
  });

  it('is the status the act got, alone, when it is the one expected', () => {
    expect(answeredOutcome(['201'], { answeredActs: [{ useCase: 'Place an order', status: 201 }] }, translate)).toEqual({ outcomes: ['201'] });
  });

  it('is the status of the last act: the acts before it set the scene', () => {
    expect(answeredOutcome(['403'], { answeredActs: [{ useCase: 'Sign in', status: 200 }, { useCase: 'Cancel an order', status: 403 }] }, translate)).toEqual({ outcomes: ['403'] });
  });

  it('shows no code and says no answer was recorded for an act that threw', () => {
    expect(answeredOutcome(['201'], { answeredActs: [{ useCase: 'Place an order' }], status: 'failed' }, translate)).toEqual({ outcomes: [], expectedOutcome: '201 expected · no answer recorded' });
  });

  it('says no answer was recorded in French too, for a run that stopped before its act', () => {
    expect(answeredOutcome(['201', '202'], { status: 'failed' }, createTranslator(CATALOGS.fr, 'fr'))).toEqual({ outcomes: [], expectedOutcome: '201, 202 attendus · aucune réponse relevée' });
  });

  it('is the statuses the scenario expects when the run recorded no answer', () => {
    expect(answeredOutcome(['201', '202'], {}, translate)).toEqual({ outcomes: ['201', '202'] });
  });
});

describe('what the editor’s Box says of an input a reaction called', () => {
  it('says its origin unverified when no Then after the message checks it, as the report’s Box does', () => {
    const scenario = { key: 'k', feature: 'f', line: 1, inputs: [{ system: 'customers', ops: ['read the address'], unverifiedOrigin: true as const }] };

    expect(boxInputs({ systems: [] } as never, scenario, { status: 'passed' }, translate)).toEqual([
      { name: { text: 'customers' }, label: 'read the address · called while the message was handled, provenance unverified', intention: 'system', payloads: [] },
    ]);
  });
});

describe('what the editor’s Box says of a query no mock answered', () => {
  it('draws it among the inputs, what it got back behind the card, as the report’s Box does', () => {
    const scenario = { key: 'k', feature: 'f', line: 1, inputs: [] };
    const unmocked = { operation: 'catalog:products:readProduct', samples: ['{"responseStatus":404}'] };

    expect(boxInputs({ systems: [] } as never, scenario, { status: 'passed', unmockedQueries: [unmocked] }, translate)).toEqual([
      { name: { text: 'catalog:products:readProduct' }, label: 'not stubbed · to prepare in a Given, or to be recognised by the filter of the stub a Given poses, unless this call should not be made', intention: 'unchecked', payloads: [expect.anything()] },
    ]);
  });
});
