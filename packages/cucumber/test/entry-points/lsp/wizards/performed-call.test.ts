import { describe, expect, it } from 'vitest';
import { performedCall } from '../../../../src/entry-points/lsp/wizards/performed-call';

const at = (text: string, line: number, typed: string) => {
  const character = text.split('\n')[line]!.indexOf('performs(') + 'performs('.length;
  return { start: { line, character }, end: { line, character: character + typed.length } };
};

describe('the call that performs a use case', () => {
  it('names the use case alone when it needs nothing', () => {
    const text = "When.ActorPerforms('{actor} pays', ({ actor }) => actor.performs(pay));";

    expect(performedCall(text, at(text, 0, 'pay'), 'payOrder', [])).toBe("When.ActorPerforms('{actor} pays', ({ actor }) => actor.performs(payOrder));");
  });

  it('opens the object of what it needs, no key guessed from the step: the compiler names each one missing', () => {
    const text = ["When.ActorPerforms('{actor} ships {orderId}', async ({ actor, orderId }) => {", '  await actor.performs(ship);', '});'].join('\n');

    expect(performedCall(text, at(text, 1, 'ship'), 'shipOrder', ['orderId', 'warehouseId', 'carrierId'])).toBe(
      ["When.ActorPerforms('{actor} ships {orderId}', async ({ actor, orderId }) => {", '  await actor.performs(shipOrder, {});', '});'].join('\n'),
    );
  });

  it('keeps the object the call already passes, as written', () => {
    const text = "When.ActorPerforms('{actor} books a slot for {orderId:string}', ({ actor, orderId }) => actor.performs(bookASlot, { id: orderId }));";

    expect(performedCall(text, at(text, 0, 'bookASlot'), 'bookASlot', ['id'])).toBe(text);
  });

  it('keeps the keys already given and adds none it still needs in their stead', () => {
    const text = "When.ActorPerforms('{actor} ships {orderId}', ({ actor, orderId }) => actor.performs(ship, { id: orderId, express: true }));";

    expect(performedCall(text, at(text, 0, 'ship'), 'shipOrder', ['id', 'warehouseId', 'carrierId'])).toBe(
      "When.ActorPerforms('{actor} ships {orderId}', ({ actor, orderId }) => actor.performs(shipOrder, { id: orderId, express: true }));",
    );
  });

  it('reads the object the call passes on the lines after its name', () => {
    const text = ["When.ActorPerforms('{actor} books a slot for {orderId:string}', ({ actor, orderId }) =>", '  actor.performs(bookASlot,', '    { id: orderId },', '  ));'].join('\n');

    expect(performedCall(text, at(text, 1, 'bookASlot'), 'bookASlot', ['id'])).toBe(text);
  });

  it('takes no comment after the name for an object passed', () => {
    const text = "When.ActorPerforms('{actor} books {orderId}', ({ actor, orderId }) => actor.performs(book /* the order, then the slot */));";

    expect(performedCall(text, at(text, 0, 'book'), 'bookSlot', ['id', 'slotId'])).toBe(
      "When.ActorPerforms('{actor} books {orderId}', ({ actor, orderId }) => actor.performs(bookSlot, {} /* the order, then the slot */));",
    );
  });
});
