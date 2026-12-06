import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { declareDomainTag } from '../../../../src/entry-points/cli/commands/declare-domain-tag';

let project: string;
beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'declare-domain-tag-'));
});
afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

const configFile = () => path.join(project, 'semantic-cucumber.json');
const written = () => fs.readFileSync(configFile(), 'utf8');

describe('associating an API tag with a domain in semantic-cucumber.json', () => {
  it('creates the file when the project has none', () => {
    expect(declareDomainTag(project, 'promotions', 'summer-sale')).toEqual({ file: configFile(), outcome: 'created' });
    expect(written()).toBe('{\n  "domainTags": { "promotions": ["summer-sale"] }\n}\n');
  });

  it('adds domainTags after the last key, in the indentation of the file, leaving the rest as written', () => {
    fs.writeFileSync(configFile(), '{\n    "root": "test",\n    "stacks": { "mysql": {} }\n}\n');

    expect(declareDomainTag(project, 'promotions', 'summer-sale').outcome).toBe('changed');
    expect(written()).toBe('{\n    "root": "test",\n    "stacks": { "mysql": {} },\n    "domainTags": { "promotions": ["summer-sale"] }\n}\n');
  });

  it('adds a tag to a domain that declares some, and another domain beside it, the other keys untouched', () => {
    fs.writeFileSync(configFile(), '{\n  "domainTags": {\n    "promotions": ["summer-sale"]\n  },\n  "reports": "out"\n}\n');

    declareDomainTag(project, 'promotions', 'clearance');
    declareDomainTag(project, 'orderShare', 'order-share');

    expect(written()).toBe(
      '{\n  "domainTags": { "promotions": ["summer-sale", "clearance"], "orderShare": ["order-share"] },\n  "reports": "out"\n}\n',
    );
  });

  it('leaves the file as it is when the domain already has the tag', () => {
    fs.writeFileSync(configFile(), '{ "domainTags": { "promotions": ["summer-sale"] } }\n');

    expect(declareDomainTag(project, 'promotions', 'summer-sale').outcome).toBe('unchanged');
    expect(written()).toBe('{ "domainTags": { "promotions": ["summer-sale"] } }\n');
  });

  it('refuses a file that does not parse, naming it, rather than rewriting it', () => {
    fs.writeFileSync(configFile(), '{ broken');

    expect(() => declareDomainTag(project, 'promotions', 'summer-sale')).toThrow(configFile());
    expect(written()).toBe('{ broken');
  });
});
