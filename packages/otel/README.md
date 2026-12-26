# @semantic-cucumber/otel

Optional instrumentation of the service under test, for the sequence diagrams of the
[semantic-cucumber](https://www.npmjs.com/package/@semantic-cucumber/cucumber) report: started in the service
process (`node --import @semantic-cucumber/otel/register …`), it writes the calls the service makes during
each scenario, which the report draws as a sequence.

**It runs inside your service**, so it is installed where the service runs during the integration tests:
in the image or the container that starts it. Install it as a dev dependency:

```bash
npm install --save-dev @semantic-cucumber/otel
```

With pnpm (12 at least), the install stops on `ERR_PNPM_IGNORED_BUILDS` for `protobufjs`, which OpenTelemetry's
SDK brings in: its install script only prints a version warning, so refuse it in `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  protobufjs: false
```

It takes `@opentelemetry/api` and `@opentelemetry/core` from your project, as peer dependencies
(`api` from 1.4.1 to 1.10, `core` 2.x or 3.x): it adapts to the versions your service already uses
instead of imposing its own, so installing it changes no production entry of your `package-lock.json`.
Its own SDK packages stay in its subtree.

Its SDK is OpenTelemetry's 2.x. Beside `api` 1.10, npm warns that it overrides a peer dependency (`ERESOLVE overriding peer
dependency`): the install succeeds, and the service is traced all the same.

A service that starts its own OpenTelemetry SDK cannot be traced by it yet: OpenTelemetry takes one SDK
per process, and the service's own holds it. The instrumentation then starts nothing, says so in the
service's output, and the report says it in place of the sequences. Until the two can share an SDK, run
the tests with the service's own SDK not started — not through `OTEL_SDK_DISABLED`, which turns off this
one too.

Documentation: [sequence diagrams](https://semantic-cucumber.dev/docs/run/sequence-diagrams).
