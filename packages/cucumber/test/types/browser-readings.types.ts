import { Browser, immediately, Then, within, type BrowserReading } from '../../src';

// What the browser holds is no element of a page: the editor refuses a screen verb on it.
// @ts-expect-error — the route is read by holdsIn.
Then.Fact('the member is on the cart').shown(Browser.route);
// @ts-expect-error — nothing appears in the storage of a browser.
Then.Fact('a preference is kept').appears(Browser.localStorage);
// @ts-expect-error — nothing disappears from the cookies.
Then.Fact('the session ends').disappears(Browser.cookies);
// @ts-expect-error — the cookies are not shown, nor hidden.
Then.Fact('there is no session').not.shown(Browser.cookies);
// @ts-expect-error — the route does not appear.
Then.Fact('no redirection').not.appears(Browser.route, immediately());
// @ts-expect-error — the route does not disappear.
Then.Fact('the route stays').not.disappears(Browser.route, immediately());

Then.Fact('the member is redirected').holdsIn(Browser.route, within('5s'), (routes) => routes.should.contain({ route: '/cart' }));
Then.Fact('the preference is persisted').holdsIn(Browser.localStorage, (entries) => entries.should.contain({ key: 'theme' }));
Then.Fact('the member has a session').holdsIn(Browser.cookies, (cookies) => cookies.should.contain({ name: 'auth' }));

// A helper of a project annotates the reading it receives.
export const readBack = (reading: BrowserReading<{ readonly route: string }>): void => {
  Then.Fact('the route is read back').holdsIn(reading, (routes) => routes.should.haveCount(1));
};
readBack(Browser.route);
