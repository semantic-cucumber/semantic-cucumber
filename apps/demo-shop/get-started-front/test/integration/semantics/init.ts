import { initSemantics } from '@semantic-cucumber/cucumber';
import { Actors } from '@semantic-cucumber/cucumber/front';
import { front } from '@semantic-cucumber/system';

import { CartPage } from './pages/cart.page';
import { ForbiddenPage } from './pages/forbidden.page';
import { NotFoundPage } from './pages/not-found.page';
import { ProductsPage } from './pages/products.page';
import { UnauthorizedPage } from './pages/unauthorized.page';

const infra = front({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:4200', replay: true })
  .withExternalApis('interception');

initSemantics({
  infra,
  actors: { visitor: Actors.Anonymous },
  pages: [ProductsPage, CartPage, UnauthorizedPage, ForbiddenPage, NotFoundPage],
});
