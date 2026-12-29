import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { runCucumber } from '@cucumber/cucumber/api';
import { supportCodeLibraryBuilder } from '../../src/index';

type SupportCode = ReturnType<typeof supportCodeLibraryBuilder.finalize>;
export type Envelope = Parameters<NonNullable<Parameters<typeof runCucumber>[2]>>[0];

export interface PlayedFeature {
  readonly envelopes: readonly Envelope[];
  readonly support: SupportCode;
}

/** Plays a feature in this process, with the steps `declareSuite` registers, as `cucumber-js` plays those it loads. */
export async function playFeature(feature: string, declareSuite: () => void): Promise<PlayedFeature> {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-played-'));
  const file = path.join(folder, 'orders.feature');
  let identifier = 0;
  supportCodeLibraryBuilder.reset(folder, () => String((identifier += 1)));
  declareSuite();
  const support = supportCodeLibraryBuilder.finalize();
  const envelopes: Envelope[] = [];
  try {
    fs.writeFileSync(file, feature);
    await runCucumber(
      {
        sources: { defaultDialect: 'en', paths: [file], names: [], tagExpression: '', order: 'defined' },
        support,
        runtime: { dryRun: false, failFast: false, filterStacktraces: true, parallel: 0, retry: 0, retryTagFilter: '', strict: true, worldParameters: {} },
        formats: { stdout: 'progress', files: {}, publish: false, options: {} },
      },
      { cwd: folder, stdout: new PassThrough() },
      (envelope) => envelopes.push(envelope),
    );
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return { envelopes, support };
}
