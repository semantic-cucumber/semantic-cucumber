import { describe, expect, it } from 'vitest';

import { captureFileName } from './gallery';

describe('a capture of the gallery', () => {
  it('is filed under the language the report was opened in, as the site reads it', () => {
    expect(captureFileName('use-case', 'fr')).toBe('use-case.fr.json');
  });
});
