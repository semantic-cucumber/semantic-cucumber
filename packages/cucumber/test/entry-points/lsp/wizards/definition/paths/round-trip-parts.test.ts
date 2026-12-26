import fs from 'node:fs';
import { expect, it } from 'vitest';
import { PATHS_PARTS } from './definition-paths-parts';
import { PARTS } from './round-trip-parts';

it.each([
  ['the definitions written again', 'round-trip', PARTS],
  ['the steps whose paths are walked', 'definition-paths', PATHS_PARTS],
])('has a test file for each part of %s, or some would never be played', (_, name, parts) => {
  const played = fs
    .readdirSync(import.meta.dirname)
    .flatMap((file) => new RegExp(`^${name}-(\\d+)\\.paths\\.test\\.ts$`).exec(file)?.[1] ?? [])
    .map(Number)
    .sort((first, second) => first - second);

  expect(played).toEqual(Array.from({ length: parts }, (_unused, index) => index + 1));
});
