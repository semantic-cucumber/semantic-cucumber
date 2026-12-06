import { describe, expect, it } from 'vitest';
import { addAlongside, remove, sectionOf } from '../../../../src/entry-points/cli/codemod/package-manifest';

const manifest = (extra: Record<string, unknown> = {}) =>
  JSON.stringify(
    { name: 'projet', devDependencies: { '@cucumber/cucumber': '^11.0.0' }, ...extra },
    null,
    2,
  ) + '\n';

describe('addAlongside', () => {
  it('files the dependency in the same section as the reference one', () => {
    const { content, changed } = addAlongside(
      manifest(),
      '@cucumber/cucumber',
      '@semantic-cucumber/cucumber',
      '^1.0.0',
    );

    expect(changed).toBe(true);
    expect(JSON.parse(content).devDependencies).toEqual({
      '@cucumber/cucumber': '^11.0.0',
      '@semantic-cucumber/cucumber': '^1.0.0',
    });
  });

  it('follows the reference into dependencies if it is there', () => {
    const source =
      JSON.stringify({ name: 'projet', dependencies: { '@cucumber/cucumber': '^11.0.0' } }, null, 2) +
      '\n';

    const { content } = addAlongside(source, '@cucumber/cucumber', '@semantic-cucumber/cucumber', '*');

    expect(Object.keys(JSON.parse(content).dependencies)).toContain('@semantic-cucumber/cucumber');
  });

  it('guesses nothing if the reference is missing', () => {
    const source = JSON.stringify({ name: 'projet' }, null, 2) + '\n';

    expect(addAlongside(source, '@cucumber/cucumber', '@semantic-cucumber/cucumber', '*')).toEqual({
      content: source,
      changed: false,
    });
  });

  it('is idempotent', () => {
    const once = addAlongside(manifest(), '@cucumber/cucumber', '@semantic-cucumber/cucumber', '*');
    const twice = addAlongside(once.content, '@cucumber/cucumber', '@semantic-cucumber/cucumber', '*');

    expect(twice).toEqual({ content: once.content, changed: false });
  });

  it('declares nothing again when the project installed the library before attaching it, in another section', () => {
    const source = manifest({ dependencies: { '@semantic-cucumber/cucumber': 'file:../semantic-cucumber-cucumber-0.0.0.tgz' } });

    expect(addAlongside(source, '@cucumber/cucumber', '@semantic-cucumber/cucumber', '*')).toEqual({ content: source, changed: false });
  });

  it('preserves the indentation and the end of file', () => {
    const source = '{\n    "devDependencies": {\n        "@cucumber/cucumber": "^11.0.0"\n    }\n}\n';

    const { content } = addAlongside(source, '@cucumber/cucumber', '@semantic-cucumber/cucumber', '*');

    expect(content).toContain('\n    "devDependencies"');
    expect(content.endsWith('\n')).toBe(true);
  });
});

describe('remove', () => {
  it('removes the dependency', () => {
    const added = addAlongside(manifest(), '@cucumber/cucumber', '@semantic-cucumber/cucumber', '*');

    const { content, changed } = remove(added.content, '@semantic-cucumber/cucumber');

    expect(changed).toBe(true);
    expect(JSON.parse(content).devDependencies).toEqual({ '@cucumber/cucumber': '^11.0.0' });
  });

  it('removes it from every section an earlier attach declared it in', () => {
    const twice = manifest({ dependencies: { '@semantic-cucumber/cucumber': '^0.1.0', '@semantic-cucumber/system': '^0.1.0' } });
    const declared = JSON.parse(twice);
    declared.devDependencies['@semantic-cucumber/cucumber'] = '*';

    const { content, changed } = remove(JSON.stringify(declared, null, 2) + '\n', '@semantic-cucumber/cucumber');

    expect(changed).toBe(true);
    expect(JSON.parse(content)).toMatchObject({
      dependencies: { '@semantic-cucumber/system': '^0.1.0' },
      devDependencies: { '@cucumber/cucumber': '^11.0.0' },
    });
    expect(content).not.toContain('"@semantic-cucumber/cucumber"');
  });

  it('touches nothing if the dependency is missing', () => {
    const source = manifest();

    expect(remove(source, '@semantic-cucumber/cucumber')).toEqual({ content: source, changed: false });
  });
});

describe('sectionOf', () => {
  it('finds the declaring section', () => {
    expect(sectionOf(JSON.parse(manifest()), '@cucumber/cucumber')).toBe('devDependencies');
  });

  it('returns undefined for a missing dependency', () => {
    expect(sectionOf(JSON.parse(manifest()), 'inconnue')).toBeUndefined();
  });
});
