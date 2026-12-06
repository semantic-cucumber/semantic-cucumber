import { h } from './core';
import { navigate } from './router';
import { session } from './session';
import { toaster } from './toaster';
import { accountMenuEntries } from '../../common/src/account-menu';
import type { SignedIn } from '../../common/src/session';

let open = false;
let repaint: () => void = () => {};

// One listener for the whole visit: a click outside the menu, or Escape, closes it.
document.addEventListener('click', (event) => {
  if (open && !(event.target as HTMLElement).closest('.account-menu')) close();
});
document.addEventListener('keydown', (event) => {
  if (open && event.key === 'Escape') {
    close();
    document.querySelector<HTMLElement>('.account-menu .identity')?.focus();
  }
});

function close(): void {
  open = false;
  repaint();
}

/** Who is signed in, as a button that opens the menu of their account. */
export function accountMenu(signedIn: SignedIn): HTMLElement {
  const element = h('div', { class: 'account-menu' });
  const signOut = (): void => {
    close();
    session.end();
    toaster.info('Signed out');
    navigate('/');
  };
  // The button stays: replacing it under the click would make that click look like one outside the menu.
  const trigger = h('button', {
    type: 'button',
    class: 'identity',
    'data-testid': 'signed-in-as',
    'data-initial': signedIn.email.charAt(0),
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-controls': 'account-menu',
    onClick: () => {
      open = !open;
      paint();
    },
  }, signedIn.email);
  const paint = (): void => {
    trigger.setAttribute('aria-expanded', String(open));
    element.replaceChildren(
      trigger,
      ...(open
        ? [
            h('ul', { id: 'account-menu', role: 'menu', class: 'menu-popup', 'aria-label': 'Your account' },
              ...accountMenuEntries(signedIn).map((entry) =>
                h('li', { role: 'none' }, h('a', { role: 'menuitem', href: entry.href, onClick: close }, entry.label)),
              ),
              h('li', { role: 'separator' }),
              h('li', { role: 'none' }, h('button', { type: 'button', role: 'menuitem', onClick: signOut }, 'Sign out')),
            ),
          ]
        : []),
    );
  };
  repaint = paint;
  open = false;
  paint();
  return element;
}
