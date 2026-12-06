// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { UI } from '@semantic-cucumber/cucumber';
import { stockAlert } from '../../vanilla/src/stock-alert';
import type { Product } from '../../common/src/catalog-api';

const DESK_LAMP = { sku: 'desk-lamp', name: 'Desk lamp' } as Product;

function sent(address: string): HTMLInputElement {
  const email = document.querySelector<HTMLInputElement>('#alert-email')!;
  email.value = address;
  document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  return email;
}

function refused(address: string): HTMLInputElement {
  document.body.replaceChildren(stockAlert(DESK_LAMP));
  return sent(address);
}

describe('the e-mail of a back-in-stock alert, in the vanilla storefront', () => {
  it('is refused with its message linked to the field, as the library reads it', () => {
    const reading = UI.components.textbox(UI.by.css('#alert-email')).data(refused('not an address'));

    expect(reading).toMatchObject({ value: 'not an address', invalid: true, error: 'Enter a valid e-mail address' });
  });

  it('is no longer invalid once a valid address is sent', () => {
    // The alert is never answered: the field is read as the click leaves it.
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    refused('not an address');
    const email = sent('ada@example.com');
    vi.unstubAllGlobals();

    expect(email.hasAttribute('aria-invalid')).toBe(false);
    expect(email.hasAttribute('aria-errormessage')).toBe(false);
  });
});
