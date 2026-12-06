# site-captures

The gallery of the site (`../semantic-cucumber-site`, promise 3) shows real report views, captured from
the benches by this tool rather than drawn by hand: a capture that drifts from the report would be the very
documentation drift the site argues against.

```bash
bash tools/site-captures/trace-orders.sh   # the orders suite of demo-shop, instrumented: sequence diagrams
npm run ti:run -w @demo-shop/inventory -- --no-serve   # the inventory suite: the use case
(cd apps/demo-shop/storefront && npx semantic-cucumber run --no-serve)   # the storefront suite: the replay
npx tsx tools/site-captures/cli.ts [dir]   # → ../semantic-cucumber-site/src/assets/gallery
npx vite-node --config vitest.config.ts tools/site-captures/application-cli.ts [dir]   # → …/gallery/demo-shop
```

`trace-orders.sh` needs Docker (MySQL and the WireMock of the bench) and runs the service on the host with
`@semantic-cucumber/otel`. The captures read the report it writes; rerun both when the report changes.

Each capture is made once per language the library speaks, the report opened in that language
(`use-case.en.json`, `use-case.fr.json`…): the site shows the one of its reader's language.

The use case and the sequence diagram are exported live (`use-case.<language>.json`, `sequence.<language>.json`): their markup,
the dialog the report opens for each box or arrow, and the CSS rules they use. The tool clicks each part as a
reader would and keeps the report's own dialog, so the site shows the report's rendering rather than a second
one. The use case keeps the size the report laid it out at: its wires are placed in pixels. The rights
matrix is exported the same way (`rights.<language>.json`).

The replay is not exported: the storefront's whole report is copied as `front-report.html`, and the site
embeds it with `?embed=replay&scenario=board.feature:20`, which renders that scenario's player alone (066).
The orders report is copied whole too (`orders-report.html`): the site links both for a reader to explore.

The site's "See a real report" opens the application page of demo-shop (084 · 4): its seven projects, the map of
their exchanges, each one's report — what Pages would publish of them (`writeHubSite`, 078). `application-cli.ts`
copies from this machine's store the projects of the application that ran on the current branch, and writes their
pages as static files, once per language in `demo-shop/<language>/`: a page beside the rail (the application's home,
a project's home) reads in the language it was written in; run every suite of demo-shop first (`semantic-cucumber run` in each, the storefront included),
so the page shows the branch's last runs. It runs under `vite-node` with the root Vitest configuration: the library's
pages import their template as text.
