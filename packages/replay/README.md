# @semantic-cucumber/replay

The capture of a front-end scenario for its replay in the
[semantic-cucumber](https://www.npmjs.com/package/@semantic-cucumber/cucumber) report, independent of the tool
that drives the browser.

A project on Playwright does not install it: `@semantic-cucumber/playwright` already includes it. Install it only
to add replay to a browser client of your own, built on another tool:

```bash
npm install --save-dev @semantic-cucumber/replay
```

`BrowserReplay` records the journey. Give it a `PageScripting` adapter: its one required method,
`run(source, element?)`, plays a function in the page, on an element designated the way your tool designates one.

```ts
import { BrowserReplay, type PageScripting } from '@semantic-cucumber/replay';

declare const scripting: PageScripting<string>;
const replay = new BrowserReplay(scripting);
```

The client exposes it as its `replay` property, and calls `captureStartingPage` once the page is open,
`beforeGesture` before each interaction, and `acceptResponse` for the stylesheets, fonts and images the page receives.

The whole adapter of a Puppeteer client is in the documentation:
[another browser tool](https://semantic-cucumber.dev/docs/extend/another-browser-tool).
