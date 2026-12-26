import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EVERYDAY_STEPS } from './definition-paths-parts';
import { PATHS_GAPS, ROUND_TRIP_GAPS, pathsKey, roundTripKey, showsOneOf } from './known-gaps';
import type { Representative } from './round-trip-representatives';
import { EXPLORED_PROJECTS } from './starts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const representatives = JSON.parse(fs.readFileSync(path.join(HERE, 'round-trip-representatives.json'), 'utf8')) as Representative[];

describe('the known gaps of the paths bench', () => {
  it('name only definitions the round trip replays', () => {
    const replayed = new Set(representatives.map(roundTripKey));

    expect(Object.keys(ROUND_TRIP_GAPS).filter((key) => !replayed.has(key))).toEqual([]);
  });

  it('name only steps the bench starts from', () => {
    const started = new Set(EXPLORED_PROJECTS.flatMap((explored) => explored.starts.map((start) => pathsKey(explored.name, start.step))));

    expect(Object.keys(PATHS_GAPS).filter((key) => !started.has(key))).toEqual([]);
  });
});

it('starts the everyday run from steps the bench has', () => {
  const started = new Set(EXPLORED_PROJECTS.flatMap((explored) => explored.starts.map((start) => pathsKey(explored.name, start.step))));

  expect(EVERYDAY_STEPS.filter((key) => !started.has(key))).toEqual([]);
});

describe('a path the bench finds unsound', () => {
  const sound = { editShowsOtherwise: [], stepRead: 'semantic', ambiguous: [], compileErrors: [], leftToWrite: [] };
  const exampleRow = PATHS_GAPS[pathsKey('orders', 'Given Dave is a cashier')]!;
  const unknownColumn = "orders.steps.ts:8: Object literal may only specify known properties, and 'name' does not exist in type 'Partial<OrderRow>'.";
  const exampleStep = 'the customer cancels the order "42"';

  it('shows a known gap when every error it has is the one the gap tells', () => {
    expect(showsOneOf(exampleRow, { ...sound, compileErrors: [unknownColumn, unknownColumn] })).toBe(true);
  });

  it('shows more than the gap as soon as one error is another', () => {
    expect(showsOneOf(exampleRow, { ...sound, compileErrors: [unknownColumn, "orders.steps.ts:9: Cannot find name 'ordersDb'."] })).toBe(false);
  });

  it('shows more than the gap when the step is no longer read, whatever its errors', () => {
    expect(showsOneOf(exampleRow, { ...sound, stepRead: 'undefined', compileErrors: [unknownColumn] })).toBe(false);
  });

  it('shows a known gap when the step it made ambiguous is the example the bench typed', () => {
    expect(showsOneOf(exampleRow, { ...sound, stepRead: 'ambiguous', ambiguous: [exampleStep] })).toBe(true);
  });

  it('shows more than the gap when another step became ambiguous', () => {
    expect(showsOneOf(exampleRow, { ...sound, stepRead: 'ambiguous', ambiguous: [exampleStep, 'Dave is a cashier'] })).toBe(false);
  });

  it('shows no gap where none is known', () => {
    expect(showsOneOf([], { ...sound, compileErrors: [unknownColumn] })).toBe(false);
  });
});
