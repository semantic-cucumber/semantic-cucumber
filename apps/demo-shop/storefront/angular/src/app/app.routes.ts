import type { Routes } from '@angular/router';
import { AccountComponent } from './account/account.component';
import { ForbiddenComponent } from './access/forbidden.component';
import { NotFoundComponent } from './access/not-found.component';
import { UnauthorizedComponent } from './access/unauthorized.component';
import { CartComponent } from './cart/cart.component';
import { CatalogComponent } from './catalog/catalog.component';
import { guardFor } from './guards';
import { HomeComponent } from './home/home.component';
import { LoginComponent } from './login/login.component';
import { ManagementComponent } from './management/management.component';
import { OrderComponent } from './orders/order.component';
import { OrdersComponent } from './orders/orders.component';
import { ProductComponent } from './product/product.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: HomeComponent },
  { path: 'login', component: LoginComponent },
  { path: 'products', component: CatalogComponent },
  { path: 'products/:sku', component: ProductComponent },
  { path: 'unauthorized', component: UnauthorizedComponent },
  { path: 'cart', component: CartComponent, canActivate: [guardFor('signed-in')] },
  { path: 'account', component: AccountComponent, canActivate: [guardFor('signed-in')] },
  { path: 'orders', component: OrdersComponent, canActivate: [guardFor('signed-in')] },
  { path: 'orders/:orderId', component: OrderComponent, canActivate: [guardFor('signed-in')] },
  { path: 'forbidden', component: ForbiddenComponent, canActivate: [guardFor('signed-in')] },
  { path: 'admin', component: ManagementComponent, canActivate: [guardFor('merchandisers')] },
  { path: 'not-found', component: NotFoundComponent },
  { path: '**', redirectTo: 'not-found' },
];
