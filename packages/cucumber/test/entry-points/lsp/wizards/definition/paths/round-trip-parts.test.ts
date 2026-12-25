import fs from 'node:fs';
import { expect, it } from 'vitest';
import { PARTS } from './round-trip-parts';

it('has a test file for each part of the definitions written again, or some would never be played', () => {
  const played = fs
    .readdirSync(import.meta.dirname)
    .flatMap((file) => /^round-trip-(\d+)\.integration\.test\.ts$/.exec(file)?.[1] ?? [])
    .map(Number)
    .sort((first, second) => first - second);

  expect(played).toEqual(Array.from({ length: PARTS }, (_, index) => index + 1));
});
