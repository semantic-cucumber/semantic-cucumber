import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isHookShownInFailure, isLibraryLocation, trimFailureMessage } from '../../../src/entry-points/formatters/failure-trim';

// A stack holds the paths of the machine: `C:\repo\...` and `file:///C:/repo/...` on Windows.
const LIBRARY = path.resolve('/repo/packages/cucumber');
const SUITE = path.resolve('/repo/apps/demo-shop/orders');
const inLibrary = (relative: string): string => path.join(LIBRARY, relative);
const inSuite = (relative: string): string => path.join(SUITE, relative);

describe('a failure as run prints it', () => {
  it('recognises the library’s hooks however Cucumber writes their place: relative, absolute or a file URL', () => {
    expect(isLibraryLocation('../../../packages/cucumber/src/effects/install.ts', LIBRARY, SUITE)).toBe(true);
    expect(isLibraryLocation(`file:${pathToFileURL(inLibrary('dist/chunk-MRJSBGNO.js')).pathname}`, LIBRARY, SUITE)).toBe(true);
    expect(isLibraryLocation(inLibrary('src/index.ts'), LIBRARY, SUITE)).toBe(true);
  });

  it('keeps the suite’s own hooks, and a sibling folder whose name starts like the library’s', () => {
    expect(isLibraryLocation('test/integration/support/hooks.ts', LIBRARY, SUITE)).toBe(false);
    expect(isLibraryLocation(path.resolve('/repo/packages/cucumber-extras/hooks.ts'), LIBRARY, SUITE)).toBe(false);
  });

  it('keeps the error and the suite’s frames, drops the library’s and Node’s, and reads paths from the suite', () => {
    const message = [
      'Error: No element matches { after: {"id":"o-1","status":"CONFIRMED"} }; the closest one differs on — after.status.',
      `    at Object.contains (${inLibrary('src/runtime/fact-checks/row-match.ts')}:333:13)`,
      `    at World.<anonymous> (${inSuite('test/integration/steps/ordering.steps.ts')}:64:13)`,
      `    at World.<anonymous> (${inLibrary('src/runtime/steps/enriched.ts')}:671:17)`,
      `    at once (${pathToFileURL(inLibrary('dist/chunk-MRJSBGNO.js')).href}:158:12)`,
      '    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
      `    at async World.wrapper (${inLibrary('src/runtime/fact-checks/neighbour-facets.ts')}:21:14)`,
    ].join('\n');

    expect(trimFailureMessage(message, LIBRARY, SUITE)).toBe(
      [
        'Error: No element matches { after: {"id":"o-1","status":"CONFIRMED"} }; the closest one differs on — after.status.',
        `    at World.<anonymous> (${path.join('test/integration/steps/ordering.steps.ts')}:64:13)`,
      ].join('\n'),
    );
  });

  it('shows a hook only when it is the failure, not when it passed or was skipped after it', () => {
    expect(isHookShownInFailure('PASSED')).toBe(false);
    expect(isHookShownInFailure('SKIPPED')).toBe(false);
    expect(isHookShownInFailure('FAILED')).toBe(true);
    expect(isHookShownInFailure('PENDING')).toBe(true);
  });

  it('leaves alone a message line that only looks like a path', () => {
    const message = 'expected "/repo/packages/cucumber/x" to equal "y"';

    expect(trimFailureMessage(message, LIBRARY, SUITE)).toBe(message);
  });
});
