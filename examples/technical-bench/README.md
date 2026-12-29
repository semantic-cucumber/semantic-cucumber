# technical-bench — what the library promises about its transports, proven through `run`

A maintainer's bench without business consistency. It carries what the demo-shop showcase should not. Each scenario
names the promise it proves, and was seen failing against the defect it guards against.

```
service/                a Node service (node:http): one route per thing to check, reached on a real port
schemas/                the Avro schemas, read by the service and by the suite
docker-compose.yml      its own stack, on ports apart from demo-shop's (service 3910, Kafka 9196 and 9195, mocks 9197 and 9198)
test/integration/
  features/http/        the query and headers of an actor and of a call, responses by type, request bodies.
                        Three external APIs, two under one mock server and one on its own, and two external APIs
                        on one route told apart by their mount points.
                        A feature in `# language: fr`, played by `run`, read by the editor and by the analysis
                        like the English ones.
                        A mock of the baseline found again by its name after the suite reloaded its mappings.
                        A way of doing that fails on purpose (@failing-way), played alone.
                        Two commands of one API in one use case, each checked by its own phrase.
                        A call no mock answers, reported as an input not mocked.
                        A reserved route the service forgot to guard, passed by an actor presenting nothing.
                        An answer posed for after a write, both under a mount point.
  features/bus/         an Avro message, framed the Confluent way, read by its decode with its key and headers.
                        An Avro event published by the suite (a factory that returns bytes), its key keeping the order.
                        A slice that reads both topics of the bus together, a message reported once.
  features/push/        an alert pushed on an SSE stream. The cut (@cut) and the refused channel (@refused-channel),
                        each played alone
test/report/            the report suite of the service bench (run by npm run test:report): the bus slices, the
                        feature in French, the holes screen facing two operations of one API
browser/                the front suite, a project of its own: a sign-in in sessionStorage, two actors taking turns,
                        what the browser keeps (tab, cookie, IndexedDB) set then read back, the browser conditions
                        (time, network, screen, permission), dialogs, forms, frames, captures, and a route called
                        at two moments, counted once, a mock of a whole API posed after one of its
                        operations (its report suite in browser/test/report)
```

```bash
npm run ti:run -w @examples/technical-bench
npm run ti:dry -w @examples/technical-bench            # matches the steps, without a stack
npm run ti:cut -w @examples/technical-bench            # the service cuts its push channel: the scenario must fail and name it
npm run ti:refused-channel -w @examples/technical-bench # the service refuses its push channel: only the check on it fails
npm run ti:calls -w @examples/technical-bench          # each scenario keeps the calls it made, on each mock server
npm run ti:failing-way -w @examples/technical-bench    # the default way passes, the other fails, and the report must show it
npm run ti:own-driver -w @examples/technical-bench     # a push client the project wrote, given to withPush, reads the pushed alert
npm run ti:browser -w @examples/technical-bench
```

`declaration-forms/` is a project of its own too. Its report names each system however the project wrote it, through an
alias, a factory, an object of systems, a subclass, a default export. Its stack runs on ports apart from the other
benches (service 3914, MySQL 3915, mock 9201). Its report suite starts and stops that stack itself, once the library is
built.

```bash
npx vitest run --config tools/report-mutations/vitest.config.ts declaration-forms
```

Its `commonjs/` folder is the same shop checked by a CommonJS suite, on the same stack. Its steps load a copy of the
library the report formatter does not, and its report suite is run by the same command with `declaration-forms` alone.

Run it when a change touches the way the report names systems or the way the library is built.

Run it when a change touches the HTTP transport (or the bus, push, or the browser client), and once before a
release. The `ti:*` scripts check what the library sends and reads. The report suites in `test/report` and
`browser/test/report` run with `npm run test:report` at the root of the repository.
