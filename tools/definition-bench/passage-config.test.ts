import { describe, expect, it } from 'vitest';

import { passageConfigOf } from './passage-config';

describe('the configuration a case is played with', () => {
  it("keeps the project's own and plays only the features of the case, never the rest of the project", () => {
    expect(passageConfigOf('../../cucumber.mjs', ['test/integration/features/passage/shown.feature', 'test/integration/features/legacy'])).toBe(
      [
        "import project from '../../cucumber.mjs';",
        '',
        "export default { ...project, paths: [\"test/integration/features/passage/shown.feature\",\"test/integration/features/legacy\"] };",
        '',
      ].join('\n'),
    );
  });
});
