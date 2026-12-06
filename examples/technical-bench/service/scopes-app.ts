import type { BenchRequest, BenchResponse } from './routes.ts';

// Where each action is shown decides whose it is. The club shows its title and a sign-out button around a tab, each
// tab in a container of its own. On the tab of the events, two dialogs are rendered apart from the club, one named
// with a button in a toolbar of its own, one found by its class, and a cookie banner no page declares. The header
// opens a menu rendered apart too, named by the button that opens it. The letters list stands beside the letter shown.
const HEADER = `<header><nav><a href="/club/events">Club</a></nav><button type="button" aria-controls="club-menu">Club menu</button></header>`;
const CLUB_MENU = `<ul id="club-menu" role="menu" aria-label="Club"><li role="menuitem">Rules</li></ul>`;
const COOKIES = `<div class="cookie-banner"><button type="button">Accept cookies</button></div>`;

const DIALOGS = `<div role="dialog" aria-label="Book the event"><div role="toolbar" aria-label="Choices"><button type="button">Book</button></div></div>
<div role="dialog" class="reminder" aria-label="Reminder"><button type="button">Remind me</button></div>`;

const club = (title: string, tab: string, apart = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>
${HEADER}
<main><section class="club"><h1>The club</h1><button type="button">Sign out</button><div class="club-tab">${tab}</div></section></main>
${CLUB_MENU}
${COOKIES}
${apart}
</body></html>`;

const EVENTS = club('Events', '<h2>Events</h2><button type="button">Export the events</button>', DIALOGS);
const PROFILE = club('Profile', '<h2>Profile</h2><button type="button">Change the photo</button>');

const LETTER = `<!doctype html><html><head><meta charset="utf-8"><title>A letter</title></head><body>
${HEADER}
<main><div class="letters"><a href="/letters/42">First letter</a> <a href="/letters/43">Second letter</a></div>
<div class="letter"><h2>The first letter</h2><button type="button">Answer the letter</button></div></main>
</body></html>`;

// The copies of a numbered name are proven on the screens of their own page. The lockers show one box at a time, at the
// same place whatever its number; the storage and the depot, a screen no page declares, show two boxes together at
// that same place.
const lockers = (box: string) => `<!doctype html><html><head><meta charset="utf-8"><title>Lockers</title></head><body>
<main class="lockers"><section><h3>Shelf</h3><button type="button">Box ${box}</button></section>
<div><button type="button">Open the locker</button><button type="button">Close the locker</button></div></main>
</body></html>`;

// Each box beside its heading: two boxes alone in their blocks would read as the numbers of a pagination.
const TWO_BOXES = `<section><h3>Shelf</h3><button type="button">Box 1</button></section><section><h3>Shelf</h3><button type="button">Box 2</button></section>`;

const STORAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Storage</title></head><body>
<main class="storage">${TWO_BOXES}<a href="/depot">To the depot</a></main>
</body></html>`;

const DEPOT = `<!doctype html><html><head><meta charset="utf-8"><title>Depot</title></head><body>
<main class="depot">${TWO_BOXES}<p data-testid="thanks">Thank you</p></main>
</body></html>`;

const SCREENS: Readonly<Record<string, string>> = { '/club/events': EVENTS, '/club/profile': PROFILE, '/letters/42': LETTER, '/storage': STORAGE, '/depot': DEPOT };

/** The screen, or undefined for a request that is not one of them. */
export function answerScopesApp(request: BenchRequest): BenchResponse | undefined {
  if (request.method === 'GET' && request.url.pathname === '/lockers') return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: lockers(request.url.searchParams.get('box') ?? '1') };
  const screen = request.method === 'GET' ? SCREENS[request.url.pathname] : undefined;
  return screen === undefined ? undefined : { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: screen };
}
