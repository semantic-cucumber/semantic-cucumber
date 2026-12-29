# sqlite-engine — an engine written outside the library

The proof that the engine guide ([Writing an engine](https://semantic-cucumber.dev/docs/extend/writing-an-engine)
and [The engine contract](https://semantic-cucumber.dev/docs/extend/engine-contract)) is enough. It is a SQLite
engine written by following that guide alone, without changing anything in the library, and it imports only the
public API of `@semantic-cucumber/system`.

```
service/library.ts      the service under test, a lending desk that writes its loans to SQLite
test/integration/       the semantic-cucumber suite, with a Systems.SqlDatabase view that stays the same from one engine to another
  semantics/systems/engines/
    sqlite.ts                 the engine: dialect, client on node:sqlite (nothing to install), Adapters.sqlEngine(…)
    sqlite.contract.test.ts   the library's SQL contract played on this engine (Vitest, in npm run test:unit)
    sqlite.test.ts            its own tests
                              (the suite loads semantics/**/!(*.test).ts, so Cucumber does not load them)
```

```bash
npm run ti:run -w @examples/sqlite-engine     # 3 scenarios, the report shows the "library" database
npx vitest run examples/sqlite-engine          # the SQL contract and the engine's own tests
```

The contract leaves out its fingerprint cases, because SQLite has no hash function and the dialect declares no
fingerprint.

The service runs inside the suite's process, behind the transport (`back({ send })`), so the example needs neither
a port nor a container. The database is a file (`.data/library.db`), read by the engine as a remote service would
write it. `DATABASE_URL` picks another one.
