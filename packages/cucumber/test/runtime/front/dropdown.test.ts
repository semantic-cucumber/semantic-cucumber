// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { UI } from '../../../src/runtime/front/pages';
import { forgetDeclaredSelectors } from '../../../src/runtime/front/elements/declared-containers';

const COUNTRY = `<label>Country <select id="field">
  <option value="">Choose one</option>
  <option value="fr" selected>France</option>
  <option value="be">Belgium</option></select></label>`;

const TOPPINGS = `<label for="field">Toppings</label><select id="field" multiple>
  <option value="cheese" selected>Cheese</option>
  <option value="ham">Ham</option>
  <option value="egg" selected>Egg</option></select>`;

function readFrom(html: string, dropdown: { data: (element: Element) => unknown } = UI.components.dropdown(UI.by.css('#field'))): unknown {
  document.body.innerHTML = html;
  return dropdown.data(document.querySelector('#field') as Element);
}

describe('a dropdown', () => {
  afterEach(() => forgetDeclaredSelectors());

  it('reads its label without its options, the choice and the options by value and label', () => {
    expect(readFrom(COUNTRY)).toEqual({
      label: 'Country',
      chosen: { value: 'fr', label: 'France' },
      options: [
        { value: '', label: 'Choose one' },
        { value: 'fr', label: 'France' },
        { value: 'be', label: 'Belgium' },
      ],
      enabled: true,
    });
  });

  it('declared multiple reads every option selected', () => {
    const toppings = UI.components.dropdown(UI.by.css('#field'), { multiple: true });

    expect(readFrom(TOPPINGS, toppings)).toMatchObject({
      label: 'Toppings',
      chosen: [
        { value: 'cheese', label: 'Cheese' },
        { value: 'egg', label: 'Egg' },
      ],
    });
  });

  it('reads no choice on a select that allows several and was not declared so', () => {
    const read = readFrom(TOPPINGS) as Record<string, unknown>;

    expect(read).not.toHaveProperty('chosen');
    expect(read['unreadableChoices']).toContain('{ multiple: true }');
  });

  it('reads no choice on a select declared multiple that allows only one', () => {
    const read = readFrom(COUNTRY, UI.components.dropdown(UI.by.css('#field'), { multiple: true })) as Record<string, unknown>;

    expect(read['unreadableChoices']).toContain('allows only one');
  });

  it('reads no option at all, rather than none offered, on what is no select', () => {
    const read = readFrom('<div id="field" role="combobox" aria-label="Country">France</div>') as Record<string, unknown>;

    expect(read).not.toHaveProperty('options');
    expect(read['unreadableChoices']).toContain('<div>');
  });

  it('is disabled when every one of its options is', () => {
    const read = readFrom('<select id="field"><option disabled>None</option></select>');

    expect(read).toMatchObject({ enabled: false });
  });
});
