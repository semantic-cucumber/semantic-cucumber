import { defineConfig } from 'tsup';

/**
 * ESM and CommonJS both: OpenTelemetry's auto-instrumentation is reliable in CommonJS through `--require`, fickle in
 * ESM, and the SUT's build decides which one applies. The OpenTelemetry packages stay external: they are loaded in the
 * SUT's process, and a bundled copy would make a second SDK and break the one registry of instrumentations.
 */
export default defineConfig({
  entry: { index: 'src/index.ts', register: 'src/register.ts' },
  format: ['esm', 'cjs'],
  // sequence-format is never published: its types are written into otel's own, or a user's tsc fails with TS2307. Read
  // by its real path, since through the workspace link the declarations kept an import of a file dist never holds.
  dts: { resolve: ['@semantic-cucumber/sequence-format'], compilerOptions: { rootDir: '..', paths: { '@semantic-cucumber/sequence-format': ['../sequence-format/src/index.ts'] } } },
  clean: true,
  sourcemap: true,
  external: [/^@opentelemetry\//],
});
