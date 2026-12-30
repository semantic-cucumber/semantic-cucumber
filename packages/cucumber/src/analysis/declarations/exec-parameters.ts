import { blankComments, TYPE_ARGUMENTS } from '../sources/source-text';
import { balanced, IDENT, isTriggerTable, namedEntriesOf, objectField, parametersOfExec } from './actions';

/**
 * What an exec takes after its tool: nothing, or an input the call passes as an object. `required` holds the keys that
 * input cannot do without, absent when its type is written elsewhere.
 */
export interface ExecInput {
  readonly taken: boolean;
  readonly required?: readonly string[];
}

/** What a use case needs passed: by its own exec, or by that of each trigger when several endpoints serve it. */
export interface ExecParameters {
  readonly own?: ExecInput;
  readonly byTrigger: ReadonlyMap<string, ExecInput | undefined>;
}

/**
 * Read where its call is written, from the source as it stands; kept out of the declaration, which says what the use
 * case is, not how a step calls it.
 */
export function execParametersOf(source: string, useCase: string): ExecParameters | undefined {
  const content = blankComments(source);
  const call = new RegExp(String.raw`(?:const|let|var)\s+${useCase}\s*=\s*UseCases\.create${TYPE_ARGUMENTS}\s*\(\s*\{`, 'u').exec(content);
  const body = call === null ? undefined : balanced(content, call.index + call[0].length - 1);
  if (body === undefined) return undefined;
  const entry = objectField(body, 'ui') ?? objectField(body, 'http');
  if (entry === undefined) return undefined;
  if (!isTriggerTable(entry)) {
    const own = inputOfExec(entry);
    return { ...(own === undefined ? {} : { own }), byTrigger: new Map() };
  }
  return { byTrigger: new Map(namedEntriesOf(entry).map(({ name, entry: served }) => [name, inputOfExec(served)])) };
}

/**
 * The input an exec takes, with the keys it cannot do without (`exec: (http, { sku, gift = false }: { sku: string; gift?: boolean })`
 * → `sku`), read in the type written beside it. An input typed elsewhere (`line: CartLine`) has no key to read here:
 * none is read rather than half of them. An input the exec can do without is still passed: `performs` asks for it.
 */
function inputOfExec(entry: string): ExecInput | undefined {
  const parameters = parametersOfExec(entry);
  if (parameters === undefined) return undefined;
  const input = parameters[1]?.trim();
  if (input === undefined) return { taken: false };
  const pattern = input.startsWith('{') ? balanced(input, 0) : undefined;
  const named = pattern === undefined ? new RegExp(String.raw`^${IDENT}\s*\??`, 'u').exec(input)?.[0] : `{${pattern}}`;
  if (named === undefined) return { taken: true };
  if (named.trimEnd().endsWith('?')) return { taken: true, required: [] };
  if (/^\s*:\s*void\s*$/u.test(input.slice(named.length))) return { taken: false };
  const type = /^\s*:\s*(\{[\s\S]*)$/u.exec(input.slice(named.length))?.[1];
  const members = type === undefined ? undefined : balanced(type, 0);
  if (type === undefined || members === undefined || type.slice(members.length + 2).trim() !== '') return { taken: true };
  const required = requiredKeysOfMembers(members);
  return required === undefined ? { taken: true } : { taken: true, required };
}

function requiredKeysOfMembers(members: string): string[] | undefined {
  const required: string[] = [];
  for (const member of membersOf(members)) {
    const key = new RegExp(String.raw`^(?:readonly\s+)?(['"]?)(${IDENT})\1\s*(\?)?\s*:`, 'u').exec(member);
    if (key?.[2] === undefined) return undefined;
    if (key[3] === undefined) required.push(key[2]);
  }
  return required;
}

/** The members of an object type, parted where it parts them (`;`, `,`, a line), never inside the type of one of them. */
function membersOf(members: string): string[] {
  const parted: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < members.length; index += 1) {
    const character = members[index]!;
    if (character === "'" || character === '"' || character === '`') index = endOfQuotedText(members, index);
    else if ('<([{'.includes(character)) depth += 1;
    else if (')]}'.includes(character) || (character === '>' && members[index - 1] !== '=')) depth -= 1;
    else if (depth === 0 && ';,\n'.includes(character)) {
      parted.push(members.slice(start, index));
      start = index + 1;
    }
  }
  parted.push(members.slice(start));
  return parted.map((member) => member.trim()).filter((member) => member !== '');
}

function endOfQuotedText(text: string, opening: number): number {
  for (let index = opening + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === text[opening]) return index;
  }
  return text.length;
}
