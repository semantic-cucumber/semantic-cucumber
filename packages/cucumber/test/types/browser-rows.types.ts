import { Browser, Then, within } from '../../src';

// The rows a check of the browser reads: a list, of one row for the route.
Then.Fact('the user is redirected to {route:string}').holdsIn(Browser.route, within('5s'), (rows, { route }) => {
  return rows.map((row) => row.route).should.contain([route]);
});
Then.Fact('the theme is kept as {theme:string}').holdsIn(Browser.localStorage, (rows, { theme }) => rows.some((row) => row.key === 'pref.theme' && row.value === theme));
Then.Fact('the checkout is at {step:string}').holdsIn(Browser.sessionStorage, (rows, { step }) => rows.some((row) => row.key === 'checkout.step' && row.value === step));
Then.Fact('the member has a session').holdsIn(Browser.cookies, (rows) => rows.some((row) => row.name === 'auth' && row.value !== ''));

// @ts-expect-error — the route is read as a list of rows, not as one row.
Then.Fact('the route is read as one row').holdsIn(Browser.route, (row) => row.route);

// @ts-expect-error — a row of the storage has a key and a value, no name.
Then.Fact('a stored entry is named').holdsIn(Browser.localStorage, (rows) => rows[0]?.name);

// @ts-expect-error — a row of the session storage has a key and a value, no name.
Then.Fact('an entry of the tab is named').holdsIn(Browser.sessionStorage, (rows) => rows[0]?.name);

// @ts-expect-error — a cookie has a name and a value, no key.
Then.Fact('a cookie has a key').holdsIn(Browser.cookies, (rows) => rows[0]?.key);
