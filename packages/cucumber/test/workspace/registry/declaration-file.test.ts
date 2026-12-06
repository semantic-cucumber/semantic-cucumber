import { describe, expect, it } from 'vitest';
import { DeclarationFileError, withDeclaration } from '../../../src/workspace/registry/declaration-file';

const withApplication = (text: string | undefined, application: string | undefined): string | undefined => withDeclaration(text, 'application', application);

const shop = `{
  "env": {
    "up": "docker compose up -d"
  },
  "stacks": {
    "mysql": { "vars": { "COMPOSE_PROFILES": ["mysql"] } }
  }
}
`;

describe("a project's application written in its semantic-cucumber.json", () => {
  it('comes first among the keys, at the file’s own indentation, the rest untouched', () => {
    expect(withApplication(shop, 'Acme')).toBe(`{
  "application": "Acme",
  "env": {
    "up": "docker compose up -d"
  },
  "stacks": {
    "mysql": { "vars": { "COMPOSE_PROFILES": ["mysql"] } }
  }
}
`);
    expect(withApplication('{\n    "root": "x"\n}\n', 'Acme')).toBe('{\n    "application": "Acme",\n    "root": "x"\n}\n');
  });

  it('keeps a file written on one line on one line', () => {
    expect(withApplication('{ "root": "x" }', 'Acme')).toBe('{ "application": "Acme", "root": "x" }');
  });

  it('changes only the name of an application already declared', () => {
    expect(withApplication(withApplication(shop, 'Acme'), 'Shop')).toBe(withApplication(shop, 'Shop'));
    expect(withApplication('{ "application": "A", "root": "x" }', 'B')).toBe('{ "application": "B", "root": "x" }');
  });

  it('takes the line out to leave the application, and the comma before it when it was the last key', () => {
    expect(withApplication(withApplication(shop, 'Acme'), undefined)).toBe(shop);
    expect(withApplication('{\n  "root": "x",\n  "application": "A"\n}\n', undefined)).toBe('{\n  "root": "x"\n}\n');
    expect(withApplication('{ "root": "x", "application": "A" }', undefined)).toBe('{ "root": "x" }');
  });

  it('leaves no file when nothing is left to declare', () => {
    expect(withApplication('{\n  "application": "Acme"\n}\n', undefined)).toBeUndefined();
    expect(withApplication(undefined, undefined)).toBeUndefined();
  });

  it('creates the file when the project has none, and fills an empty one', () => {
    expect(withApplication(undefined, 'Acme')).toBe('{\n  "application": "Acme"\n}\n');
    expect(withApplication('{}\n', 'Acme')).toBe('{\n  "application": "Acme"\n}\n');
  });

  it('writes a name as JSON, quotes and all', () => {
    expect(JSON.parse(withApplication('{}', 'The "shop"')!).application).toBe('The "shop"');
  });

  it('refuses a file it cannot read, rather than writing over it', () => {
    expect(() => withApplication('{ "root": ', 'Acme')).toThrow(new DeclarationFileError('it is not valid JSON'));
    expect(() => withApplication('[]', 'Acme')).toThrow(new DeclarationFileError('it is not a JSON object'));
  });

  it('refuses an edit that would change anything else than the application', () => {
    // A nested "application" is met first: replacing it would leave the declared one as it was.
    expect(() => withApplication('{ "env": { "application": "x" }, "application": "A" }', 'B')).toThrow(DeclarationFileError);
  });
});

describe("a project's repository written in its semantic-cucumber.json", () => {
  it('is a line of its own, beside the application, which stays first when written after it', () => {
    const withHub = withDeclaration('{\n  "root": "x"\n}\n', 'hub', 'git@gitlab.com:team/shop-semantic.git');

    expect(withDeclaration(withHub, 'application', 'Acme')).toBe('{\n  "application": "Acme",\n  "hub": "git@gitlab.com:team/shop-semantic.git",\n  "root": "x"\n}\n');
  });

  it('comes right after the application, which stays first, on several lines or on one', () => {
    expect(withDeclaration('{\n  "application": "Acme",\n  "root": "x"\n}\n', 'hub', 'git@a:x.git')).toBe('{\n  "application": "Acme",\n  "hub": "git@a:x.git",\n  "root": "x"\n}\n');
    expect(withDeclaration('{ "application": "Acme", "root": "x" }', 'hub', 'git@a:x.git')).toBe('{ "application": "Acme", "hub": "git@a:x.git", "root": "x" }');
  });

  it('changes and goes alone, the application untouched', () => {
    const declared = '{\n  "application": "Acme",\n  "hub": "git@a:x.git"\n}\n';

    expect(withDeclaration(declared, 'hub', 'git@b:y.git')).toBe('{\n  "application": "Acme",\n  "hub": "git@b:y.git"\n}\n');
    expect(withDeclaration(declared, 'hub', undefined)).toBe('{\n  "application": "Acme"\n}\n');
  });
});
