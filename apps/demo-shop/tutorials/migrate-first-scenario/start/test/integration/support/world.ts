import { setWorldConstructor, World } from '@cucumber/cucumber';

export interface ShopResponse {
  readonly status: number;
  readonly body: unknown;
}

export class ShopWorld extends World {
  token?: string;
  response?: ShopResponse;
}

setWorldConstructor(ShopWorld);
