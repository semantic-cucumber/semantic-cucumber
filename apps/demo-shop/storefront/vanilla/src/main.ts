import '../../common/styles.css';
import { h } from './core';
import { refusalFor, type Audience } from '../../common/src/access';
import { mountToaster, paintHeader } from './chrome';
import { exact, startRouter, withParameter, type Route } from './router';
import { cart } from './cart';
import { catalog } from './catalog';
import { product } from './product';
import { order } from './order';
import { orders } from './orders';
import { account } from './account';
import { management } from './management';
import { forbidden, home, login, notFound, unauthorized } from './screens';
import { session } from './session';
import { installDemoBackend } from '../../common/src/demo/install';
import { deliveryOfferClosed, deliveryOfferClosedCookie } from '../../common/src/delivery-offer';

declare const __DEMO_BACKEND__: boolean;
if (__DEMO_BACKEND__) installDemoBackend();

const app = document.getElementById('app')!;
const closeDeliveryOffer = h('button', { type: 'button', class: 'promo-close', 'aria-label': 'Close the delivery offer' }, '×');
const promo = h('div', { class: 'promo' }, 'Free delivery from ', h('strong', {}, '€50'), ' · Free returns within 30 days', closeDeliveryOffer);
closeDeliveryOffer.addEventListener('click', () => {
  document.cookie = deliveryOfferClosedCookie();
  promo.remove();
});
const header = h('header');
const main = h('main');
const footer = h('footer', { class: 'site-footer' },
  h('div', { class: 'inner' }, h('span', {}, h('strong', {}, 'demo-shop'), ' — desk essentials, delivered.'), h('span', {}, 'A demonstration shop for semantic-cucumber.')),
);
const toasterHost = h('app-toaster');
app.append(...(deliveryOfferClosed(document.cookie) ? [] : [promo]), header, main, footer, toasterHost);
mountToaster(toasterHost);

const guard = (audience: Audience) => (): string | null => {
  session.refresh();
  return refusalFor(audience, session.signedIn.get());
};

const routes: Route[] = [
  { match: exact('/'), screen: home },
  { match: exact('/login'), screen: login },
  { match: exact('/products'), screen: catalog },
  { match: withParameter('/products/', 'sku'), screen: product },
  { match: exact('/unauthorized'), screen: unauthorized },
  { match: exact('/cart'), screen: cart, guard: guard('signed-in') },
  { match: exact('/account'), screen: account, guard: guard('signed-in') },
  { match: exact('/orders'), screen: orders, guard: guard('signed-in') },
  { match: withParameter('/orders/', 'orderId'), screen: order, guard: guard('signed-in') },
  { match: exact('/forbidden'), screen: forbidden, guard: guard('signed-in') },
  { match: exact('/admin'), screen: management, guard: guard('merchandisers') },
  { match: exact('/not-found'), screen: notFound },
];

startRouter(main, routes, () => {
  session.refresh();
  paintHeader(header);
});
