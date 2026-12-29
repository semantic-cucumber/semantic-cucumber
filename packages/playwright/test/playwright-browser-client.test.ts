import { describe, expect, it } from 'vitest';
import { front } from '@semantic-cucumber/system';
import { FrontInfra } from '@semantic-cucumber/system/internal';
import { PlaywrightBrowserClient } from '../src/index';

class ShopBrowserClient extends PlaywrightBrowserClient {
  addressOf(path: string): string {
    return `${this.baseUrl}${path}`;
  }
}

describe('PlaywrightBrowserClient', () => {
  it('is the client front() builds from a configuration', () => {
    const infra = front({ baseUrl: 'http://localhost:4300' });

    expect(infra).toBeInstanceOf(FrontInfra);
    // Loaded from the built package, not from these sources: the class is another object, of the same name.
    expect(infra.client.constructor.name).toBe('PlaywrightBrowserClient');
  });

  it('is extended by a project, whose client front() keeps with its own methods', () => {
    const infra = front({ client: new ShopBrowserClient({ baseUrl: 'http://localhost:4300' }) });

    expect(infra.client.addressOf('/cart')).toBe('http://localhost:4300/cart');
  });

  it('captures the replay only when its configuration asks for it', () => {
    expect(new PlaywrightBrowserClient().replay).toBeUndefined();
    expect(new PlaywrightBrowserClient({ replay: true }).replay?.onKeyframe).toBeTypeOf('function');
  });
});
