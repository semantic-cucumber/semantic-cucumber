import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';
import { refusedByCheck } from '../../src/entry-points/cli/check/check-refusals';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-public-identity-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const ACTORS = `import { Actors } from '@semantic-cucumber/cucumber';\n`;

function checked(files: Readonly<Record<string, string>>) {
  for (const [relative, content] of Object.entries({ 'features/cart.feature': 'Feature: Cart\n', ...files })) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
  return check({ root });
}

const foundIn = (body: string) =>
  checked({ 'semantics/customer.actor.ts': `${ACTORS}export class Customer extends Actors.Human {\n${body}\n}\n` }).publicIdentityMembers.map(({ line, member }) => `${line} ${member}`);

describe('what an actor presents, written public in its class', () => {
  it('is said at its line, and refuses nothing', () => {
    const result = checked({ 'semantics/customer.actor.ts': `${ACTORS}export class Customer extends Actors.Human {\n  credentials() { return {}; }\n}\n` });

    expect(result.publicIdentityMembers).toEqual([{ file: 'semantics/customer.actor.ts', line: 3, actor: 'Customer', member: 'credentials' }]);
    expect(refusedByCheck(result)).toBe(false);
  });

  it.each([
    ['a method', 'credentials(): Credentials { return {}; }', 'credentials'],
    ['an asynchronous one', 'override async authenticate(): Promise<void> {}', 'authenticate'],
    ['one said public', 'public scopes(): readonly string[] { return []; }', 'scopes'],
    ['an arrow kept in a field', 'assignRoles = async (roles: readonly string[]) => undefined;', 'assignRoles'],
    ['a field', "roles = ['customer'];", 'roles'],
    ['a typed field', "override roles: string[] = ['customer'];", 'roles'],
    ['a getter', "get roles(): string[] { return ['customer']; }", 'roles'],
    ['a getter of its designation', 'override get unnamed(): boolean { return true; }', 'unnamed'],
    ['an abstract method', 'abstract credentials(): Credentials;', 'credentials'],
    ['a constructor property', 'constructor(name: string, type: string, public roles: string[]) { super(name, type); }', 'roles'],
    ['a constructor property without public', 'constructor(name: string, override readonly roles: string[]) { super(name, name); }', 'roles'],
    ['a member after another on its line', "email = ''; credentials() { return {}; }", 'credentials'],
    ['a member after a regular expression', "pattern = /['\"(]/; roles = ['customer'];", 'roles'],
  ])('is found as %s', (_form, written, member) => {
    expect(foundIn(written)).toEqual([`3 ${member}`]);
  });

  it.each([
    ['a protected method', 'protected credentials() { return {}; }'],
    ['a protected field', "protected override roles = ['customer'];"],
    ['a member of the project', 'scopesOfTheShop() { return []; }'],
    ['a call in a method', 'protected credentials() {\n  this.scopes();\n  const roles = this.roles;\n  return { roles };\n}'],
    ['a parameter', 'constructor(\n  name: string,\n  roles: string,\n) { super(name, roles); }'],
    ['a member in a comment', "// credentials() { return {}; }\n  /* roles = ['customer']; */"],
    ['a protected constructor property', 'constructor(name: string, protected override roles: string[]) { super(name, name); }'],
    ['a parameter with a default', 'constructor(name: string, email = roles, roles = []) { super(name, name); }'],
    ['a value written on its own line', 'rolesOf = () =>\n  roles;\nheld =\n  roles;\nmixed = [] ||\n  roles;'],
    ['what a method runs after a quote in a regular expression', "protected credentials() {\n  const name = this.name.replace(/['\"]/, '');\n  const roles = name;\n  return { roles };\n}"],
    ['what a method runs after a bracket in a regular expression', "protected credentials() {\n  if (/[)}]|\\)/.test(this.name)) {\n    roles = [];\n  }\n  return {};\n}"],
    ['a static member', 'static roles: string[] = [];'],
  ])('is not %s', (_form, written) => {
    expect(foundIn(written)).toEqual([]);
  });

  it('is found through the classes of the project, each at its own file', () => {
    const files = {
      'semantics/token-bearer.ts': `${ACTORS}export class TokenBearer<Token> extends Actors.Human {\n  protected credentials() { return {}; }\n}\n`,
      'semantics/customer.actor.ts': `import type { Credentials } from '@semantic-cucumber/cucumber';\nexport class Customer extends TokenBearer<string> {\n  credentials(): Credentials { return {}; }\n}\n`,
    };

    expect(checked(files).publicIdentityMembers).toEqual([{ file: 'semantics/customer.actor.ts', line: 3, actor: 'Customer', member: 'credentials' }]);
  });

  it.each([
    ['after a member without a semicolon', "  email = ''\n  roles = ['customer']", 4],
    ['after a decorator', "  @logged('in')\n  roles = ['customer']", 4],
    ['after a comment', "  email = ''; // the customer's\n  roles = ['customer'];", 4],
  ])('is found %s', (_place, body, line) => {
    expect(foundIn(body)).toEqual([`${line} roles`]);
  });

  it('is found in a class whose type parameters are bound to a shape', () => {
    const bound = `${ACTORS}export class Bearer<T extends { id: string }> extends Actors.Human {\n  credentials() { return {}; }\n}\n`;

    expect(checked({ 'semantics/bearer.ts': bound }).publicIdentityMembers).toEqual([{ file: 'semantics/bearer.ts', line: 3, actor: 'Bearer', member: 'credentials' }]);
  });

  it('says nothing of a class that is no actor, even under the name of one', () => {
    const files = {
      'semantics/account.ts': 'export class Account extends Entity {\n  roles = [];\n}\nexport class Vault {\n  credentials() { return {}; }\n}\n',
      'semantics/customer-row.ts': 'export class Customer extends Row {\n  roles = [];\n}\n',
      'semantics/customer.actor.ts': `${ACTORS}export class Customer extends Actors.Human {}\n`,
    };

    expect(checked(files).publicIdentityMembers).toEqual([]);
  });

  it('says nothing of a project in JavaScript, which has no protected', () => {
    const written = 'class Customer extends Actors.Human {\n  credentials() { return {}; }\n}\n';

    expect(checked({ 'semantics/customer.actor.js': written, 'semantics/seller.actor.mjs': written, 'semantics/clerk.actor.cjs': written }).publicIdentityMembers).toEqual([]);
  });
});
