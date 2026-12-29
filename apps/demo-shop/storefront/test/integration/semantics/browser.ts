import { front } from '@semantic-cucumber/system';

// APP_BASE_URL picks the implementation: the same suite plays Angular (:4320) and vanilla (:4321).
// The services are the storefront's partners: the browser answers for them, as WireMock does for a service.
export const infra = front({
  baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:4320',
  headless: process.env['HEADLESS'] !== 'false',
  replay: process.env['REPLAY'] === 'true',
})
  .withExternalApis('interception')
  // notifications relays a push flat: its fields next to its type.
  .withPush('websocket', { url: '**/live', messageFactories: { relay: (messageName, payload) => ({ type: messageName, ...(payload as object) }) } });
