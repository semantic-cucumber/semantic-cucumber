import type { BenchRequest, BenchResponse } from './routes.ts';

// The frame of a shop on three screens: its menu in the header of each, a button of the header only the front desk
// shows, an e-mail field in the content of each declared page, a help link in the footer, also on a screen no page
// declares. The header holds a button always disabled, declared nowhere. That screen shows more in the footer, a button the scenario clicks and a link nobody follows, and a button
// in its own content. The newsletter holds a button always disabled, declared nowhere. The trigger
// of the account menu is on each screen, its entries only on the front desk, in a popup apart from the trigger. The
// front desk shows an image acted on, named by its alternative text. The menu counts the orders to handle, a number
// that changes from screen to screen, and the newsletter shows a pagination whose numbers are seen together. The
// front desk's footer lays its links out in columns, each under its heading.
const menu = (ordersToHandle: number) => `<header><nav><a href="/front-desk">Catalog</a> <a href="/front-desk">Orders to handle <span class="badge">${ordersToHandle}</span></a></nav>
<div class="account"><button type="button" data-testid="account" aria-controls="account-menu">Account</button> <button type="button" disabled>Switch the shop</button></div></header>`;

const ACCOUNT_MENU = `<div class="popup"><ul id="account-menu" role="menu" aria-label="Your account"><li role="menuitem">My orders</li></ul></div>`;

const FRONT_DESK = `<!doctype html><html><head><meta charset="utf-8"><title>Front desk</title></head><body>
${menu(1)}
<header><button type="button">Menu</button></header>
<main>
  <form><label>E-mail <input type="email" name="email"></label></form>
  <a href="/newsletter">Read the newsletter</a>
  <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'/%3E" width="16" height="16" alt="Pin the desk" role="button" tabindex="0">
</main>
<footer><a href="/front-desk">Help</a>
  <div class="footer-column"><h3>The shop</h3><ul><li><a href="/front-desk">About us</a></li><li><a href="/front-desk">Careers</a></li></ul></div>
  <div class="footer-column"><h3>Legal</h3><ul><li><a href="/front-desk">Terms</a></li><li><a href="/front-desk">Privacy policy</a></li></ul></div>
</footer>
${ACCOUNT_MENU}
</body></html>`;

const NEWSLETTER = `<!doctype html><html><head><meta charset="utf-8"><title>Newsletter</title></head><body>
${menu(3)}
<main>
  <section><p>Subscribe</p><div><label>E-mail <input type="email" name="subscriber"></label></div></section>
  <a href="/thanks">Subscribe</a>
  <button type="button">Unsubscribe</button>
  <button type="button" disabled>Download the archive</button>
  <a class="privacy" href="/newsletter">Privacy</a>
  <ul class="pages"><li><a href="/newsletter">1</a></li><li><a href="/newsletter">2</a></li><li><a href="/newsletter">3</a></li></ul>
</main>
</body></html>`;

const THANKS = `<!doctype html><html><head><meta charset="utf-8"><title>Thanks</title></head><body>
${menu(3)}
<main><p data-testid="thanks">Thank you</p><button type="button">Rate the shop</button></main>
<footer><a href="/front-desk">Help</a> <button type="button">Print the receipt</button> <a href="/thanks">Share the news</a></footer>
</body></html>`;

const SCREENS: Readonly<Record<string, string>> = { '/front-desk': FRONT_DESK, '/newsletter': NEWSLETTER, '/thanks': THANKS };

/** The screen, or undefined for a request that is not one of them. */
export function answerFrameApp(request: BenchRequest): BenchResponse | undefined {
  const screen = request.method === 'GET' ? SCREENS[request.url.pathname] : undefined;
  return screen === undefined ? undefined : { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: screen };
}
