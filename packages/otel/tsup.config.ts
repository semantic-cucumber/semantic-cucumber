import { defineConfig } from 'tsup';

/**
 * ESM and CommonJS both: OpenTelemetry's auto-instrumentation is reliable in CommonJS through `--require`, fickle in
 * ESM, and the SUT's build decides which one applies. The OpenTelemetry packages stay external: they are loaded in the
 * SUT's process, and a bundled copy would make a second SDK and break the one registry of instrumentations.
 */
export default defineConfig({
  entry: { register: 'src/register.ts' },
  format: ['esm', 'cjs'],
  dts: { compilerOptions: { stripInternal: true } },
  clean: true,
  sourcemap: true,
  external: [/^@opentelemetry\//],
});
