# setups — the orders suite played in other integration-test setups

Maintainer benches. The integration suite of orders (demo-shop) is reused through symbolic links and played as it
is, without demo-shop's "everything in containers" setup. Each bench shows what the library does when it is not the
one that starts the application, and must end as orders does in its own setup. See
[Your test setup](https://semantic-cucumber.dev/docs/run/your-test-setup) for the setups the library supports.

```
orders-on-host/             orders on the host through env.start (+ health), MySQL, Kafka and WireMock in demo-shop's
                            compose. The application and the tests use the same addresses (env.vars)
orders-in-process/          orders started inside the test process, its dependencies started by Testcontainers on
                            random ports. await at the top of init.ts (ES modules)
orders-infra-built-later/   the same, in the form a CommonJS suite needs (no await at the top of a module):
                            initSemantics({ infra: async () => back(…)… })
orders-in-container/        the tests in a container on demo-shop's Compose network, beside orders and its
                            dependencies. The library is installed from its npm pack archives. orders receives the
                            address of the mock mount point through the compose file, since run does not start it
shared/orders-in-process.ts starting the containers and orders, shared by the two benches that start orders in process
```

```bash
cd examples/setups/orders-on-host && npm run ti:run
cd examples/setups/orders-in-process && npm run ti:run          # Node >= 22.22 (testcontainers)
cd examples/setups/orders-infra-built-later && npm run ti:run
cd examples/setups/orders-in-container && npm run ti:run        # reports copied into reports/ with docker cp
```

Each `ti:run` takes the demo-shop stack lock. The symbolic links are intended. They also check that a suite shared
through links is analysed like any other. The benches that start orders in process run Kafka on `confluentinc/cp-kafka:7.5.0`. Testcontainers
12.2 declares 7.9.0 ready, then that broker stops, because it refuses the advertised address `0.0.0.0`.
