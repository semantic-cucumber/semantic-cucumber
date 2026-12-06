import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../src/model/check';
import { initFileNote } from '../../../../src/entry-points/cli/check/check-notes';

describe('the init file check names', () => {
  // The features and the steps are named from the analysed root: a file named from elsewhere reads as another project.
  it('is named from the analysed root, as the other files of the report are', () => {
    const result = { editor: { infra: { initFile: '/repository/tests/semantics/init.ts' } } } as unknown as CheckResult;

    expect(initFileNote(result, '/repository/tests')).toEqual({ initFile: 'semantics/init.ts' });
  });

  it('is absent while the project calls no initSemantics', () => {
    expect(initFileNote({ editor: {} } as unknown as CheckResult, '/repository/tests')).toEqual({});
  });
});
