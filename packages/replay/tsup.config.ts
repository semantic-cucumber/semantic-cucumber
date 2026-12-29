import { defineConfig } from 'tsup';
import { rrwebBundleEsbuildPlugin } from './build/rrweb-bundle-text';

export default defineConfig({
  entry: { index: 'src/index.ts', internal: 'src/internal.ts', 'snapshot-restore': 'src/snapshot-restore.ts' },
  format: ['esm', 'cjs'],
  dts: { compilerOptions: { stripInternal: true } },
  clean: true,
  sourcemap: true,
  external: ['@semantic-cucumber/system'],
  esbuildPlugins: [rrwebBundleEsbuildPlugin],
});
