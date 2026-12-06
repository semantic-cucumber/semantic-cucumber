# @semantic-cucumber/playwright

The front-end infrastructure of [semantic-cucumber](https://www.npmjs.com/package/@semantic-cucumber/cucumber),
on Playwright: `front({ baseUrl })` drives a browser for the suite, intercepts or forwards the app's API calls,
pushes WebSocket messages, and captures each scenario so the report can replay it.

```ts
import { initSemantics } from '@semantic-cucumber/cucumber';
import { front } from '@semantic-cucumber/playwright';

initSemantics({ infra: front({ baseUrl: 'http://localhost:4200' }).withApi('interception'), pages: [/* … */] });
```

Requires `@playwright/test` 1.42 or later (peer dependency). Documentation, installed with `@semantic-cucumber/cucumber`:
`node_modules/@semantic-cucumber/cucumber/docs/front.md`.
