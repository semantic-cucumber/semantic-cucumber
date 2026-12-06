import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openSession, uriOf, type LspSession } from './lsp-session';

// A large suite of the maintainer's, outside this repository, named by these variables.
const corpus = process.env.SEMANTIC_REFERENCE_CORPUS;
const feature = process.env.SEMANTIC_REFERENCE_FEATURE;
const FEATURE = corpus !== undefined && feature !== undefined ? path.join(corpus, feature) : '';
const KEYSTROKE_BUDGET_MS = 400;
const COMPLETION_BUDGET_MS = 100;

// A stopwatch means nothing among the hundreds of files test:unit runs at once: `npm run test:timing` runs it alone.
const measured = process.env.SEMANTIC_TIMING === '1' && fs.existsSync(FEATURE);

describe.skipIf(!corpus || !feature || !measured)('typing in a feature of a large suite', () => {
  const text = fs.existsSync(FEATURE) ? fs.readFileSync(FEATURE, 'utf8') : '';
  let session: LspSession;

  beforeAll(async () => {
    session = await openSession(corpus!);
    session.open(uriOf(FEATURE), text);
    await session.diagnostics(uriOf(FEATURE));
  }, 60_000);

  afterAll(async () => {
    await session.shutdown();
  });

  it(`shows its diagnostics again within ${KEYSTROKE_BUDGET_MS} ms of a keystroke`, async () => {
    const added = text.trimEnd().split('\n').length;
    const durations: number[] = [];
    for (let version = 2; version <= 7; version++) {
      const withStep = version % 2 === 0;
      const started = performance.now();
      session.change(uriOf(FEATURE), version, withStep ? `${text.trimEnd()}\n    And nobody wrote this step\n` : text);
      await session.diagnostics(uriOf(FEATURE), (all) => all.some((diagnostic) => diagnostic.code === 'undefined' && diagnostic.range.start.line === added) === withStep);
      durations.push(performance.now() - started);
    }
    const median = [...durations].sort((left, right) => left - right)[Math.floor(durations.length / 2)] ?? Infinity;

    expect(median).toBeLessThan(KEYSTROKE_BUDGET_MS);
  }, 60_000);

  it(`completes a step within ${COMPLETION_BUDGET_MS} ms of a keystroke`, async () => {
    const line = text.trimEnd().split('\n').length;
    const durations: number[] = [];
    for (let version = 20; version <= 25; version++) {
      const typed = `    Given ${'x'.repeat(version - 19)} `;
      session.change(uriOf(FEATURE), version, `${text.trimEnd()}\n${typed}\n`);
      const started = performance.now();
      await session.request('textDocument/completion', { textDocument: { uri: uriOf(FEATURE) }, position: { line, character: typed.length } });
      durations.push(performance.now() - started);
    }
    const median = [...durations].sort((left, right) => left - right)[Math.floor(durations.length / 2)] ?? Infinity;

    expect(median).toBeLessThan(COMPLETION_BUDGET_MS);
  }, 60_000);
});
