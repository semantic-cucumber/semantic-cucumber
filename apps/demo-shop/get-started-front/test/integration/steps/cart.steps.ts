import { Then, When } from '@semantic-cucumber/cucumber';

import { UnauthorizedPage } from '../semantics/pages/unauthorized.page';
import { openCart } from '../semantics/use-cases';

When.ActorPerforms('a/the {actor} opens the cart', ({ actor }) => actor.performs(openCart));

Then.UI.AccessDenied('the visitor must sign in first').notifiedBy(UnauthorizedPage);
