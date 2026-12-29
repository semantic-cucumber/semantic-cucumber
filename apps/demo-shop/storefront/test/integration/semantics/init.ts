import { initSemantics } from '@semantic-cucumber/cucumber';
import { Actors } from '@semantic-cucumber/cucumber/front';
import { Customer } from './actors/customer.actor';
import { infra } from './browser';
import { AccountPage } from './pages/account.page';
import { CartPage } from './pages/cart.page';
import { CatalogPage } from './pages/catalog.page';
import { CatalogManagementPage } from './pages/catalog-management.page';
import { ForbiddenPage } from './pages/access/forbidden.page';
import { HomePage } from './pages/home.page';
import { Layout } from './pages/layout.page';
import { LoginPage } from './pages/login.page';
import { NotFoundPage } from './pages/access/not-found.page';
import { OrderPage } from './pages/order.page';
import { OrdersPage } from './pages/orders.page';
import { ProductPage } from './pages/product.page';
import { UnauthorizedPage } from './pages/access/unauthorized.page';

initSemantics({
  actors: { customer: Customer, visitor: Actors.Anonymous },
  pages: [Layout, HomePage, LoginPage, CatalogPage, ProductPage, CartPage, OrdersPage, OrderPage, AccountPage, CatalogManagementPage, UnauthorizedPage, ForbiddenPage, NotFoundPage],
  infra,
});
