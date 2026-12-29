import { Then, When, within } from '@semantic-cucumber/cucumber';

import { OrderListPage } from '../semantics/pages/order-list.page';

When.ActorInteractsWithUI('{actor} opens the order list', ({ actor }) => actor.open(OrderListPage));

Then.Fact('the order list shows the order {number:string}').shown(OrderListPage.orders, within('5s'), (shown, { number }) => shown.should.contain([{ number }]));
