import { describe, expect, it } from 'vitest';
import { suiteGapsOf } from '../../../../../src/entry-points/cli/generate/detection/suite-gaps';

const BACK_END = "const infra = back({ baseUrl: 'http://localhost:3000' });\ninitSemantics({ infra });\n";
const BACK_END_WITH_DATABASE = "const infra = back({ baseUrl: 'http://localhost:3000' }).withDatabase({ url: 'mysql://localhost/shop' });\n";
const FRONT_END = "const infra = front({ baseUrl: 'http://localhost:4200' });\ninitSemantics({ infra });\n";

describe('what a suite lacks for a generated declaration to work', () => {
  it('finds no browser for a page in a back-end suite', () => {
    expect(suiteGapsOf('page', BACK_END)).toEqual(['pageWithoutBrowser']);
  });

  it('finds nothing missing for a page in a front-end suite', () => {
    expect(suiteGapsOf('page', FRONT_END)).toEqual([]);
  });

  it('finds no database for a table while init.ts declares none', () => {
    expect(suiteGapsOf('table', BACK_END)).toEqual(['tableWithoutDatabase']);
  });

  it('finds nothing missing for a table once init.ts declares a database', () => {
    expect(suiteGapsOf('table', BACK_END_WITH_DATABASE)).toEqual([]);
  });

  it('finds nothing missing for a system, which needs neither', () => {
    expect(suiteGapsOf('system', FRONT_END)).toEqual([]);
  });

  it('judges nothing without an init.ts to read', () => {
    expect(suiteGapsOf('table', undefined)).toEqual([]);
  });
});
