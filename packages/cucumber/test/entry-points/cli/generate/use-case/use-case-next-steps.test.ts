import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { useCaseNextSteps } from '../../../../../src/entry-points/cli/generate/use-case/use-case-next-steps';
import type { UseCaseAnswers } from '../../../../../src/entry-points/cli/generate/use-case/use-case-plan';

const translate = createTranslator(CATALOGS.en, 'en');

const CANCEL_ORDER: UseCaseAnswers = {
  description: 'Cancel an order',
  name: 'cancelOrder',
  domain: 'ordering',
  trigger: { kind: 'http', route: 'DELETE /orders/:id', access: 'authenticated' },
};

describe('the next step once a use case is declared', () => {
  it('says to play it in a scenario with When.ActorPerforms, in the steps file that already plays its domain, with no tag: performs names it', () => {
    expect(useCaseNextSteps(CANCEL_ORDER, translate, { stepsFile: 'steps/ordering.steps.ts' })).toBe(
      [
        '➜ Next step: play this use case in a scenario, with When.ActorPerforms',
        '  in steps/ordering.steps.ts, rewriting the phrase with what the actor really does:',
        "    When.ActorPerforms('(the ){actor} does something very important with {id:string}',",
        '      ({ actor, id }) => actor.performs(cancelOrder, { id }));',
      ].join('\n'),
    );
  });

  it('says a steps file when none plays its domain yet', () => {
    expect(useCaseNextSteps(CANCEL_ORDER, translate)).toContain('  in a steps file, rewriting the phrase with what the actor really does:\n');
  });

  // Any actor may try a use case, one the application refuses included: the phrase names no type of actor.
  it('gives one phrase open to any actor', () => {
    const text = useCaseNextSteps(
      { ...CANCEL_ORDER, description: 'Pick an order', name: 'pickOrder', trigger: { kind: 'http', route: 'POST /orders', access: 'authenticated' } },
      translate,
    );

    expect(text.match(/\.performs\(/g)).toHaveLength(1);
    expect(text).toContain("When.ActorPerforms('(the ){actor} does something very important',\n      ({ actor }) => actor.performs(pickOrder));");
  });

  it('names every parameter of the route in the phrase, the callback passing each of them under its key', () => {
    const text = useCaseNextSteps({ ...CANCEL_ORDER, trigger: { ...CANCEL_ORDER.trigger, route: 'DELETE /shops/:shopId/orders/:id' } as UseCaseAnswers['trigger'] }, translate);

    expect(text).toContain("When.ActorPerforms('(the ){actor} does something very important with {shopId:string} and {id:string}',\n      ({ actor, shopId, id }) => actor.performs(cancelOrder, { shopId, id }));");
  });

  it('says, for a restricted use case whose route names a resource, how to have its scope judged', () => {
    const text = useCaseNextSteps({ ...CANCEL_ORDER, trigger: { ...CANCEL_ORDER.trigger, access: 'restricted' } as UseCaseAnswers['trigger'] }, translate);

    expect(text).toContain(
      [
        '      ({ actor, id }) => actor.performs(cancelOrder, { id }));',
        '  If the access depends on the scope of the targeted resource, write the placeholder that names it {x:resource} rather than {x:string}, place the resource in its scope with Given.ResourceInScope, and give the actor its scope with Given.ActorHasAccessToScope or scopes() on its class.',
      ].join('\n'),
    );
  });

  it('gives only the phrase for a restricted use case whose route names nothing', () => {
    expect(useCaseNextSteps({ ...CANCEL_ORDER, name: 'pickOrder', trigger: { kind: 'http', route: 'POST /orders', access: 'restricted' } }, translate)).toBe(
      [
        '➜ Next step: play this use case in a scenario, with When.ActorPerforms',
        '  in a steps file, rewriting the phrase with what the actor really does:',
        "    When.ActorPerforms('(the ){actor} does something very important',",
        '      ({ actor }) => actor.performs(pickOrder));',
      ].join('\n'),
    );
  });

  it('says to deliver its message with When.MessageReceived, for a use case a message triggers', () => {
    const text = useCaseNextSteps({ description: 'Reorder the missing stock', name: 'reorderStock', domain: 'catalog', trigger: { kind: 'event', event: 'stockShortage' } }, translate);

    expect(text).toContain('➜ Next step: play this use case in a scenario, with When.MessageReceived\n  in a steps file:\n');
    expect(text).toContain("When.MessageReceived('reorder the missing stock:',\n      (incoming: MessageDelivery, { docString: payload }) => incoming.deliver(stockShortage, payload));");
    expect(text).toContain('then, on the scenario, the tag that names this use case among those the message triggers:\n    @use-case:reorderStock');
  });

  it('says to complete the payload type of a message it created', () => {
    const text = useCaseNextSteps(
      { description: 'Reorder the missing stock', name: 'reorderStock', domain: 'catalog', trigger: { kind: 'event', event: 'stockLow', newEvent: { producer: 'inventory', topic: 'inventory', id: 'StockLow', name: 'stockLow' } } },
      translate,
      { eventsFile: 'semantics/messages/inventory.ts' },
    );

    expect(text).toContain('StockLow');
    expect(text).toContain('semantics/messages/inventory.ts');
  });

  it('warns, explaining what a factory is, that any scenario sending a message fails while no factory is declared', () => {
    const text = useCaseNextSteps({ description: 'Reorder the missing stock', name: 'reorderStock', domain: 'catalog', trigger: { kind: 'event', event: 'stockShortage' } }, translate, {
      missingFactoryIn: 'semantics/init.ts',
    });

    expect(text.split('\n').slice(-6)).toEqual([
      '',
      '⚠ Before playing it: no message factory is declared: any scenario that sends this message will fail.',
      '  A factory turns what the scenario writes into the message sent on the bus: its encoding, its envelope, as the service that reads it expects them.',
      '  Declare a factory in semantics/init.ts, on the channel, in the format of your real messages, e.g.:',
      '    .withBus({ url, messageFactories: { json: (messageName, payload) => ({ type: messageName, payload }) } })',
      '  messageName: the name of the message on the wire; payload: what the scenario writes.',
    ]);
  });

  it('says nothing of factories when one is declared', () => {
    const text = useCaseNextSteps({ description: 'Reorder the missing stock', name: 'reorderStock', domain: 'catalog', trigger: { kind: 'event', event: 'stockShortage' } }, translate);

    expect(text).not.toContain('factory');
  });
});

describe('the next step once a use case of the screen is declared', () => {
  const CANCEL_ON_SCREEN: UseCaseAnswers = {
    ...CANCEL_ORDER,
    trigger: { kind: 'ui', page: 'OrderPage', route: '/orders/:orderId', access: 'authenticated' },
  };

  it('gives the phrase that performs it, its parameters those of the page, then says to write its gestures after the open', () => {
    expect(useCaseNextSteps(CANCEL_ON_SCREEN, translate, { stepsFile: 'steps/ordering.steps.ts', useCasesFile: 'semantics/domains/ordering/use-cases.ts' })).toBe(
      [
        '➜ Next step: play this use case in a scenario, with When.ActorPerforms',
        '  in steps/ordering.steps.ts, rewriting the phrase with what the actor really does:',
        "    When.ActorPerforms('(the ){actor} does something very important with {orderId:string}',",
        '      ({ actor, orderId }) => actor.performs(cancelOrder, { orderId }));',
        '  then write its gestures after the open of OrderPage, in semantics/domains/ordering/use-cases.ts.',
      ].join('\n'),
    );
  });

  it('gives no advice on scopes for a restricted use case of the screen', () => {
    expect(useCaseNextSteps({ ...CANCEL_ON_SCREEN, trigger: { ...CANCEL_ON_SCREEN.trigger, access: 'restricted' } as UseCaseAnswers['trigger'] }, translate, { useCasesFile: 'semantics/domains/ordering/use-cases.ts' })).toBe(
      [
        '➜ Next step: play this use case in a scenario, with When.ActorPerforms',
        '  in a steps file, rewriting the phrase with what the actor really does:',
        "    When.ActorPerforms('(the ){actor} does something very important with {orderId:string}',",
        '      ({ actor, orderId }) => actor.performs(cancelOrder, { orderId }));',
        '  then write its gestures after the open of OrderPage, in semantics/domains/ordering/use-cases.ts.',
      ].join('\n'),
    );
  });
});

describe('a use case declared on a route outside the inventory', () => {
  it('says so after the next step, with the closest routes of the inventory', () => {
    const text = useCaseNextSteps(CANCEL_ORDER, translate, { outsideTheInventory: ['DELETE /orders/:id/lines', 'GET /orders'] });

    expect(text).toContain('The route DELETE /orders/:id is not in the inventory of the project. A call to a route the service does not serve fails, so check this one. The closest routes are DELETE /orders/:id/lines, GET /orders.');
  });

  it('says so without closest routes when none is near', () => {
    expect(useCaseNextSteps(CANCEL_ORDER, translate, { outsideTheInventory: [] })).toContain('The route DELETE /orders/:id is not in the inventory of the project. A call to a route the service does not serve fails, so check this one.');
  });
});
