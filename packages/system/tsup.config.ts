import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';

// Resolved from this file rather than from the working folder: the third-party notices test imports it from the root.
const manifest = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'package.json'), 'utf8')) as {
  version: string;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  testedUpTo?: Record<string, string>;
};

// The clients' ranges, from the manifest the release writes: the run checks an installed client against them. The
// library's own optional package is no client.
const clientRanges = Object.fromEntries(
  Object.entries(manifest.peerDependencies ?? {}).filter(
    ([name]) => !name.startsWith('@semantic-cucumber/') && manifest.peerDependenciesMeta?.[name]?.optional === true,
  ),
);

/**
 * A package of its own rather than a subpath of cucumber: two entries of one package each bundle their copy of the
 * shared modules (measured on `StepMatcher`), and two copies of a stateful module are two states blind to each other.
 * A separate package is resolved once by Node. The database and broker clients are no dependencies: the adapters load
 * them dynamically, only when the project observes one.
 */
export default defineConfig({
  entry: { index: 'src/index.ts', adapters: 'src/adapters.ts', internal: 'src/internal.ts' },
  // The entries share their modules in common chunks, so the library's own entry reads the same state as the
  // project's.
  splitting: true,
  format: ['esm', 'cjs'],
  // Every declaration file loads the main entry: without it, a project compiling with `declaration` that imports the
  // adapters entry alone cannot name `Row` and the other shared types it infers from it (TS2742).
  dts: { compilerOptions: { stripInternal: true }, banner: "import type {} from '@semantic-cucumber/system';" },
  clean: true,
  sourcemap: true,
  external: ['mysql2/promise', '@confluentinc/kafka-javascript'],
  // Split CommonJS is built through ESM, which leaves `import.meta` in a file Node then refuses to parse; tsup's own
  // shim would import `url`, which a browser-like test environment resolves to a polyfill without `fileURLToPath`.
  esbuildOptions(options, { format }) {
    if (format === 'cjs') options.define = { ...options.define, 'import.meta.url': '__filename' };
  },
  define: {
    __SEMANTIC_CUCUMBER_SYSTEM_VERSION__: JSON.stringify(manifest.version),
    __SEMANTIC_CUCUMBER_CLIENT_FLOORS__: JSON.stringify(clientRanges),
    __SEMANTIC_CUCUMBER_CLIENT_CEILINGS__: JSON.stringify(manifest.testedUpTo ?? {}),
  },
});
