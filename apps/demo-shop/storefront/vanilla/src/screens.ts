import { h } from './core';
import { navigate } from './router';
import { session } from './session';
import { toaster } from './toaster';
import { signIn } from '../../common/src/customers-api';
import { HOME_PHOTO, HOME_TILES } from '../../common/src/home';
import { recentlyViewed } from '../../common/src/recently-viewed';
import { photo } from './visual';

// Each screen paints the DOM contract its page declares (data-testid, roles, labels): the technology changes,
// the observable contract does not.

export function home(main: HTMLElement): void {
  const perk = (icon: string, title: string, text: string) =>
    h('div', { class: 'perk' }, h('i', { class: icon, 'aria-hidden': 'true' }), h('div', {}, h('b', {}, title), text));
  main.replaceChildren(
    h(
      'section',
      { class: 'card hero', 'data-testid': 'home' },
      h('div', {},
        h('span', { class: 'eyebrow' }, 'New season · Desk essentials'),
        h('h2', {}, 'Everything for your desk, delivered'),
        h('p', { class: 'lead' }, 'Lamps, chairs and notebooks, shipped from our warehouse within two days.'),
        h('div', { class: 'actions' }, h('a', { class: 'cta', href: '/products' }, 'Browse the catalog'), h('a', { class: 'secondary', href: '/login' }, 'I have an account')),
      ),
      h('div', { class: 'visual hero-visual', 'data-category': 'lamps', 'aria-hidden': 'true' }, photo(HOME_PHOTO)),
    ),
    ...recentlyViewedSection(),
    h('section', { class: 'categories' },
      h('h3', {}, 'Shop by category'),
      ...HOME_TILES.map((tile) =>
        h('a', { class: 'category-tile', href: `/products?category=${tile.slug}` },
          h('div', { class: 'visual', 'data-category': tile.slug, 'aria-hidden': 'true' }, photo(tile.image)),
          h('strong', {}, tile.label),
          h('span', {}, tile.tagline),
        ),
      ),
    ),
    h('section', { class: 'perks' },
      perk('delivery', 'Delivered in 2 days', 'From our own warehouse, tracked all the way.'),
      perk('returns', 'Free returns', 'Changed your mind? You have 30 days.'),
      perk('secure', 'Secure payment', 'Handled by our payment partner.'),
    ),
  );
}

function recentlyViewedSection(): HTMLElement[] {
  const viewed = recentlyViewed(sessionStorage);
  if (viewed.length === 0) return [];
  return [h('section', { class: 'recently-viewed', 'data-testid': 'recently-viewed' },
    h('h3', {}, 'Recently viewed'),
    h('ul', {}, ...viewed.map((item) => h('li', {}, h('a', { href: `/products/${item.sku}` }, item.name)))),
  )];
}

export function login(main: HTMLElement): void {
  const email = h('input', { id: 'login-email', name: 'email', type: 'email', autocomplete: 'username' }) as HTMLInputElement;
  const password = h('input', { id: 'login-password', name: 'password', type: 'password', autocomplete: 'current-password' }) as HTMLInputElement;
  const error = h('p', { role: 'alert', class: 'error', 'data-testid': 'login-error' });
  const form = h(
    'form',
    { class: 'stacked' },
    h('label', { for: 'login-email' }, 'E-mail'),
    email,
    h('label', { for: 'login-password' }, 'Password'),
    password,
    h('button', { type: 'submit', class: 'primary' }, 'Sign in'),
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const result = await signIn(email.value, password.value);
    if (!result.ok) {
      error.textContent = result.error;
      form.lastElementChild?.before(error);
      return;
    }
    session.start(result.body.token);
    toaster.success('Welcome back');
    navigate('/products');
  });
  main.replaceChildren(
    h('section', { class: 'card narrow', 'data-testid': 'login' }, h('h2', {}, 'Welcome back'), h('p', { class: 'lead' }, 'Sign in to check out and follow your orders.'), form),
  );
}

export function unauthorized(main: HTMLElement): void {
  main.replaceChildren(
    h('section', { class: 'card notice', 'data-testid': 'unauthorized', 'data-code': '401' }, h('h2', {}, 'Sign-in required'), h('p', {}, 'Sign in to see this page.'), h('a', { class: 'cta', href: '/login' }, 'Sign in to continue')),
  );
}

export function forbidden(main: HTMLElement): void {
  main.replaceChildren(
    h('section', { class: 'card notice', 'data-testid': 'forbidden', 'data-code': '403' }, h('h2', {}, 'Access denied'), h('p', {}, 'Catalog management is reserved to merchandisers.'), h('a', { href: '/products' }, 'Back to the catalog')),
  );
}

export function notFound(main: HTMLElement): void {
  main.replaceChildren(
    h('section', { class: 'card notice', 'data-testid': 'not-found', 'data-code': '404' }, h('h2', {}, 'Page not found'), h('p', {}, 'There is nothing at this address.'), h('a', { href: '/' }, 'Back to the home page')),
  );
}
