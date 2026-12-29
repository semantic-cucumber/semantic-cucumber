import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseConfiguration, withEntryAppended } from './configuration-text';

export interface DeclaredDomainTag {
  readonly file: string;
  readonly outcome: 'created' | 'changed' | 'unchanged';
}

/**
 * Adds `tag` to the tags of `domain` in the `domainTags` of the project's `semantic-cucumber.json`. Only
 * `domainTags` changes, written on one line so that the diff reads as one; a file that does not parse, or whose
 * other keys the edit would touch, is refused rather than rewritten.
 */
export function declareDomainTag(projectPath: string, domain: string, tag: string): DeclaredDomainTag {
  const file = path.join(projectPath, CONFIGURATION_FILE);
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, `{\n  ${entryOf({ [domain]: [tag] })}\n}\n`);
    return { file, outcome: 'created' };
  }
  const text = fs.readFileSync(file, 'utf8');
  const config = parseConfiguration(file, text);
  const former = (config.domainTags ?? {}) as Record<string, readonly string[]>;
  if (former[domain]?.includes(tag) === true) return { file, outcome: 'unchanged' };
  const domainTags = { ...former, [domain]: [...(former[domain] ?? []), tag] };
  const edited = 'domainTags' in config ? withValueReplaced(text, entryOf(domainTags)) : withEntryAppended(text, entryOf(domainTags));
  if (!isDeepStrictEqual(parseConfiguration(file, edited), { ...config, domainTags })) {
    throw new Error(`${file}: its "domainTags" cannot be changed alone, fix it by hand.`);
  }
  fs.writeFileSync(file, edited);
  return { file, outcome: 'changed' };
}

function entryOf(domainTags: Readonly<Record<string, readonly string[]>>): string {
  const domains = Object.entries(domainTags).map(([domain, tags]) => `${JSON.stringify(domain)}: [${tags.map((tag) => JSON.stringify(tag)).join(', ')}]`);
  return `"domainTags": { ${domains.join(', ')} }`;
}

function withValueReplaced(text: string, entry: string): string {
  const key = /"domainTags"\s*:\s*\{/.exec(text);
  if (key === null) return text;
  let depth = 0;
  let inString = false;
  for (let index = key.index + key[0].length - 1; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (character === '\\') index += 1;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if (character === '{') depth += 1;
    else if (character === '}' && --depth === 0) return text.slice(0, key.index) + entry + text.slice(index + 1);
  }
  return text;
}
