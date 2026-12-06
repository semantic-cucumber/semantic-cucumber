import { h } from './core';
import { session } from './session';
import { toaster } from './toaster';
import type { Product } from '../../common/src/catalog-api';
import { cancelStockAlert, createStockAlert, isEmailAddress } from '../../common/src/notifications-api';

/** The box of a product out of stock: leave an e-mail, be told the day it is back, change one's mind. */
export function stockAlert(product: Product): HTMLElement {
  const box = h('section', { class: 'back-in-stock', 'data-testid': 'back-in-stock', 'aria-labelledby': 'back-in-stock-title' });

  const paintForm = (typed: string): void => {
    const email = h('input', { id: 'alert-email', type: 'email', autocomplete: 'email', value: typed }) as HTMLInputElement;
    const deals = h('input', { id: 'alert-deals', type: 'checkbox' }) as HTMLInputElement;
    const error = h('div', {});
    const submit = h('button', { type: 'submit', class: 'secondary' }, 'Notify me') as HTMLButtonElement;
    const form = h('form', { class: 'notify-form', novalidate: true },
      h('h3', { id: 'back-in-stock-title' }, "Notify me when it's back in stock"),
      h('p', { class: 'notify-hint' }, 'We send one e-mail, the day it is available again.'),
      h('div', { class: 'field' }, h('label', { for: 'alert-email' }, 'E-mail'), h('div', { class: 'notify-row' }, email, submit)),
      error,
      h('label', { class: 'consent', for: 'alert-deals' }, deals, ' Also tell me about deals in this category'),
    );
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const address = email.value.trim();
      if (!isEmailAddress(address)) {
        error.replaceChildren(h('p', { id: 'alert-error', role: 'alert', class: 'error', 'data-testid': 'alert-error' }, 'Enter a valid e-mail address'));
        email.setAttribute('aria-invalid', 'true');
        email.setAttribute('aria-errormessage', 'alert-error');
        return;
      }
      error.replaceChildren();
      email.removeAttribute('aria-invalid');
      email.removeAttribute('aria-errormessage');
      submit.disabled = true;
      const result = await createStockAlert(session.token(), { sku: product.sku, email: address, categoryDeals: deals.checked });
      submit.disabled = false;
      if (!result.ok) {
        toaster.error('The alert could not be set, try again');
        return;
      }
      paintDone(address, result.body.id);
    });
    box.replaceChildren(form);
  };

  const paintDone = (address: string, alertId: string): void => {
    const cancel = async (): Promise<void> => {
      const result = await cancelStockAlert(session.token(), alertId);
      if (!result.ok) {
        toaster.error('The alert could not be cancelled, try again');
        return;
      }
      paintForm(address);
    };
    box.replaceChildren(
      h('div', { class: 'notify-done', 'data-testid': 'alert-set' },
        h('h3', { id: 'back-in-stock-title' }, "✓ You're on the list"),
        h('p', {}, "We'll write to ", h('b', { class: 'email' }, address), ` as soon as ${product.name} is back.`),
        h('button', { type: 'button', class: 'link-button', onClick: () => void cancel() }, 'Cancel the alert'),
      ),
    );
  };

  paintForm(session.signedIn.get()?.email ?? '');
  return box;
}
