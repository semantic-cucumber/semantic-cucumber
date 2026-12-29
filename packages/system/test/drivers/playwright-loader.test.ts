import { describe, expect, it } from 'vitest';
import { defaultBrowserClient, type RequireModule } from '../../src/drivers/playwright-loader';

class ReferenceClient {
  constructor(readonly config: unknown) {}
}

const notFound = (name: string): Error => Object.assign(new Error(`Cannot find module '${name}'`), { code: 'MODULE_NOT_FOUND' });

const failingWith = (error: Error): RequireModule => () => {
  throw error;
};

describe('the browser client front() builds when it is given none', () => {
  it('is the one of the Playwright package, built from the configuration', () => {
    const requireModule: RequireModule = () => ({ PlaywrightBrowserClient: ReferenceClient });

    const client = defaultBrowserClient({ baseUrl: 'http://localhost:4300' }, requireModule);

    expect(client).toBeInstanceOf(ReferenceClient);
    expect((client as unknown as ReferenceClient).config).toEqual({ baseUrl: 'http://localhost:4300' });
  });

  it('asks for the package or a client when the package is not installed', () => {
    expect(() => defaultBrowserClient(undefined, failingWith(notFound('@semantic-cucumber/playwright')))).toThrow(
      'front() was given no client, and "@semantic-cucumber/playwright" is not installed. Install it (npm install -D @semantic-cucumber/playwright @playwright/test), or pass your own client: front({ client }).',
    );
  });

  it('names Playwright itself when it is the one missing', () => {
    expect(() => defaultBrowserClient(undefined, failingWith(notFound('@playwright/test')))).toThrow(
      '"@playwright/test" is not installed. Install it (npm install -D @playwright/test), or pass your own client: front({ client }).',
    );
  });

  it('says a package installed but failing to load as such, with its cause', () => {
    expect(() => defaultBrowserClient(undefined, failingWith(new Error('unexpected token')))).toThrow(
      /"@semantic-cucumber\/playwright" is installed but could not be loaded: unexpected token/,
    );
  });
});
