# @semantic-cucumber/playwright

The front-end infrastructure of [semantic-cucumber](https://www.npmjs.com/package/@semantic-cucumber/cucumber),
on Playwright: the browser that `front({ baseUrl })`, from `@semantic-cucumber/system`, drives for the suite. It
intercepts or forwards the app's API calls, pushes WebSocket messages, and captures each scenario so the report can
replay it.

```ts
import { initSemantics } from '@semantic-cucumber/cucumber';
import { front } from '@semantic-cucumber/system';

initSemantics({ infra: front({ baseUrl: 'http://localhost:4200' }).withExternalApis('interception'), pages: [/* … */] });
```

Requires `@playwright/test` 1.42 or later (peer dependency). Documentation: [testing a front end](https://semantic-cucumber.dev/docs/test-a-front/wiring-the-browser).
