import { Then, When, within } from '@semantic-cucumber/cucumber';
import { ForbiddenPage } from '../semantics/pages/access/forbidden.page';
import { NotFoundPage } from '../semantics/pages/access/not-found.page';
import { UnauthorizedPage } from '../semantics/pages/access/unauthorized.page';
import { CatalogManagementPage } from '../semantics/pages/catalog-management.page';

When.ActorInteractsWithUI('a {actor} asks for {address:string}', ({ actor, address }) => actor.navigate(address));
When.ActorInteractsWithUI('a {actor} opens an unknown page', ({ actor }) => actor.navigate('/no-such-page'));

// Only a merchandiser has the tab: the address is the one way every role shares.
When.ActorInteractsWithUI('the {customer} opens catalog management', ({ customer }) => customer.navigate('/admin'));

When.ActorInteractsWithUI('the {actor} chooses to sign in to continue', ({ actor }) => actor.click(UnauthorizedPage.signIn));

Then.UI.RouteIs('the visitor/customer lands on {string}', within('5s'));

// An unknown address is no refusal of access, only a page reached.
Then.UI.AccessDenied('the visitor/customer must sign in first').notifiedBy(UnauthorizedPage);
Then.UI.RouteIs('the page is not found', NotFoundPage, within('5s'));

// The guard of the route answers before any gesture: the forbidden page is the refusal itself.
Then.UI.AccessDenied('the customer is refused catalog management').notifiedBy(ForbiddenPage);

Then.Fact('a sign-in required notice is shown').shown(UnauthorizedPage.notice, within('5s'), (rows) =>
  rows.should.contain({ heading: 'Sign-in required' }),
);
Then.Fact('an access denied notice is shown').shown(ForbiddenPage.notice, within('5s'), (rows) =>
  rows.should.contain({ heading: 'Access denied' }),
);
Then.Fact('a not found notice is shown').shown(NotFoundPage.notice, within('5s'), (rows) =>
  rows.should.contain({ heading: 'Page not found' }),
);
Then.Fact('the catalog management panel is shown').shown(CatalogManagementPage.panel, within('5s'), (rows) =>
  rows.should.contain({ heading: 'Catalog management' }),
);
