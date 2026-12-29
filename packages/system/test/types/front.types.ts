import { front } from '../../src/index';
import type { Adapters } from '../../src/adapters';
// @ts-expect-error drivers are assembled by back() and front(), never by a project
import { Drivers } from '../../src/index';
// @ts-expect-error drivers are assembled by back() and front(), never by a project
import { useDrivers } from '../../src/index';

interface ShopClient extends Adapters.BrowserClient, Adapters.BrowserNetwork {
  addressOf(path: string): string;
}

declare const shopClient: ShopClient;
declare const clientWithoutNetwork: Adapters.BrowserClient;

export const keepsItsOwnMethods: string = front({ client: shopClient }).client.addressOf('/cart');

// @ts-expect-error front() observes the calls of the page through the client
front({ client: clientWithoutNetwork });

export const assembled = [Drivers, useDrivers];
