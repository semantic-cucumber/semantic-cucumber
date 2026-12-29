import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { startOrders, startOrdersDependencies } from '../../../../shared/orders-in-process';
import { Customer } from './actors/customer.actor';
import { SupportAgent } from './actors/support-agent.actor';

initSemantics({
  actors: { customer: Customer, 'support agent': SupportAgent, visitor: Actors.Anonymous },
  infra: async () => {
    const dependencies = await startOrdersDependencies();
    const ordersUrl = await startOrders(dependencies);
    return back({ baseUrl: ordersUrl })
      .withDatabase({ url: dependencies.databaseUrl })
      .withExternalApis({ mockUrl: dependencies.partnersUrl })
      .withBus({ url: dependencies.brokerUrl, topicPrefix: 'shop', clientId: 'orders-ti' });
  },
});
