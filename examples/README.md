# examples — what is neither the library nor the showcase

`apps/demo-shop` is the showcase, a consistent shop with its services and their suites. This folder holds the rest,
each project with its own purpose.

| Folder | What it is | What it is for |
|---|---|---|
| [`access-requests/`](access-requests/) | A complete domain written with the library, typed and compiled but never run. A customer asks support to read one of their orders, and the API shares the order with an external helpdesk and records the request in its database. | A reference to read. It shows an actor, a use case, an external API with a command and a query, a database view, effect phrases with `within` and `immediately`, and a mock bound to its parameters. |
| [`sqlite-engine/`](sqlite-engine/README.md) | An engine written outside the library, following only the engine guide. | The proof that the guide is enough to write an engine. |
| [`technical-bench/`](technical-bench/README.md) | A maintainer's bench without business meaning. It proves through `run` what the library promises about its transports. | Changes to the HTTP transport, the bus, push or the browser client. |
| [`definition-bench/`](definition-bench/) | A maintainer's bench without business meaning. Every definition the editor's definition assistant writes is played against effects that happen or are withheld. | Changes to the definition assistant. |
| [`setups/`](setups/README.md) | The orders suite played in other integration-test setups. | Changes to how the library reaches an application it does not start. |
