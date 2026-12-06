import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { front } from '@semantic-cucumber/playwright';

import { CartPage } from './pages/cart.page';
import { ForbiddenPage } from './pages/forbidden.page';
import { NotFoundPage } from './pages/not-found.page';
import { ProductsPage } from './pages/products.page';
import { UnauthorizedPage } from './pages/unauthorized.page';

const infra = front({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:4200', replay: true })
  .withApi('interception');

initSemantics({
  infra,
  actors: { visitor: Actors.Anonymous },
  pages: [ProductsPage, CartPage, UnauthorizedPage, ForbiddenPage, NotFoundPage],
});
