import { h } from './core';
import { accountMenu } from './account-menu';
import { isMerchandiser } from '../../common/src/session';
import { session } from './session';
import { toaster, type Toast } from './toaster';

/** The header: the tabs are routes and follow the session; the active one is marked like Angular's. */
export function paintHeader(header: HTMLElement): void {
  const signedIn = session.signedIn.get();
  const link = (href: string, label: string) =>
    h('a', { href, class: location.pathname === href || location.pathname.startsWith(`${href}/`) ? 'active' : null }, label);
  const tabs = signedIn
    ? [link('/products', 'Catalog'), link('/cart', 'Cart'), link('/orders', 'Orders'), isMerchandiser(signedIn) && link('/admin', 'Catalog management')]
    : [link('/products', 'Catalog'), link('/login', 'Sign in')];
  const nav = h('nav', { id: 'main-nav' }, ...tabs);
  const menuToggle = h('button', { type: 'button', class: 'menu-toggle', 'aria-controls': 'main-nav', 'aria-expanded': 'false' }, 'Menu');
  menuToggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(open));
  });
  header.replaceChildren(
    h('a', { class: 'brand', href: '/' }, h('img', { src: '/assets/logo.svg', alt: '', width: 28, height: 28 }), 'demo-shop'),
    menuToggle,
    nav,
    ...(signedIn ? [accountMenu(signedIn)] : []),
  );
}

/** The toaster lives outside the routes, under the same element name as Angular's component. */
export function mountToaster(host: HTMLElement): void {
  const list = h('div', { class: 'toaster', 'aria-live': 'polite' });
  host.append(list);
  const paint = (toasts: readonly Toast[]): void => {
    list.replaceChildren(
      ...toasts.map((toast) =>
        h('div', { class: `toast${toast.status === 'info' ? '' : ` ${toast.status}`}`, role: 'status' }, h('span', { class: 'text' }, toast.text)),
      ),
    );
  };
  paint(toaster.toasts.get());
  toaster.toasts.subscribe(paint);
}
