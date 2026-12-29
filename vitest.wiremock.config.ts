import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

export default mergeConfig(
  base,
  // One file after another: they share one server, and each empties the journal the others read.
  defineConfig({ test: { globalSetup: ['./tools/wiremock-server/global-setup.ts'], fileParallelism: false } }),
);
