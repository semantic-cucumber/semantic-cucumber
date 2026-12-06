import { describe, expect, it } from 'vitest';
import { refuseSeveralOnScreen } from '../../../src/runtime/front/elements/one-on-screen';
import { UI } from '../../../src/runtime/front/pages';

const two = [{}, {}];

describe('an element declared as one, found several times on screen', () => {
  it.each([
    ['a button', UI.components.button('Remove'), 'The button "Remove" matches 2 elements on screen. Declare it in the actions of its list, or give it a more precise locator.'],
    ['a link', UI.components.link('Details'), 'The link "Details" matches 2 elements on screen. Declare it in the actions of its list, or give it a more precise locator.'],
    ['a field', UI.components.textbox('Code'), `The element label "Code" matches 2 elements on screen. Give the whole label, with UI.by.label('…', { exact: true }), or a more precise locator.`],
    ['a box', UI.components.checkbox('Gift wrapping'), `The element label "Gift wrapping" matches 2 elements on screen. Give the whole label, with UI.by.label('…', { exact: true }), or a more precise locator.`],
    ['a group of radios', UI.components.radioGroup('Delivery'), 'The radiogroup "Delivery" matches 2 elements on screen. Declare it in the actions of its list, or give it a more precise locator.'],
  ])('fails the reading of %s, saying how to tell them apart', (_kind, element, message) => {
    expect(() => refuseSeveralOnScreen(element, two)).toThrow(message);
  });

  it('is read when one is on screen, or none', () => {
    expect(() => refuseSeveralOnScreen(UI.components.button('Remove'), [{}])).not.toThrow();
    expect(() => refuseSeveralOnScreen(UI.components.button('Remove'), [])).not.toThrow();
  });

  it('leaves a list, a table or a locator their several elements', () => {
    expect(() => refuseSeveralOnScreen(UI.components.list(UI.by.css('li.line')), two)).not.toThrow();
    expect(() => refuseSeveralOnScreen(UI.components.table('Orders'), two)).not.toThrow();
    expect(() => refuseSeveralOnScreen(undefined, two)).not.toThrow();
  });
});
