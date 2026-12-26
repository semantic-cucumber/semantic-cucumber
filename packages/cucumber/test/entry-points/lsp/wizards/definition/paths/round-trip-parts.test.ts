import fs from 'node:fs';
import { expect, it } from 'vitest';
import { PATHS_PARTS } from './definition-paths-parts';
import { GAP_PARTS } from './round-trip-parts';

it.each([
  ['the definitions known not to be written again', /^round-trip-(\d+)\.gaps\.test\.ts$/, GAP_PARTS],
  ['the steps whose paths are walked', /^definition-paths-(\d+)\.paths\.test\.ts$/, PATHS_PARTS],
])('has a test file for each part of %s, or some would never be played', (_, named, parts) => {
  const played = fs
    .readdirSync(import.meta.dirname)
    .flatMap((file) => named.exec(file)?.[1] ?? [])
    .map(Number)
    .sort((first, second) => first - second);

  expect(played).toEqual(Array.from({ length: parts }, (_unused, index) => index + 1));
});
