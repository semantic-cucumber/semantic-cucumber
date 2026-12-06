import { describe, expect, it } from 'vitest';

import { withLicenseNotice } from '../build/rrweb-bundle-text';

describe('rrweb license notice', () => {
  it('puts the MIT notice and copyright of rrweb before the embedded bundle', () => {
    const embedded = withLicenseNotice('var rrwebSnapshot={};', '2.1.6');

    expect(embedded.split('\n')[0]).toBe(
      '/*! rrweb-snapshot 2.1.6 | MIT License | Copyright (c) 2018 Contributors (https://github.com/rrweb-io/rrweb/graphs/contributors) */',
    );
    expect(embedded.endsWith('var rrwebSnapshot={};')).toBe(true);
  });
});
