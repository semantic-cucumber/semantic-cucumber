import { actorClassesOf, type ActorClass } from '../declarations/actor-kinds';
import { blankTokens, callArguments, lineAt } from '../sources/source-text';

/** What an actor's class writes of its identity without `protected`, which puts it back among the suggestions of every step. */
export interface PublicIdentityMember {
  readonly file: string;
  readonly line: number;
  readonly actor: string;
  readonly member: string;
}

interface WrittenMember {
  readonly member: string;
  readonly offset: number;
}

const TYPESCRIPT_FILE = /\.[cm]?tsx?$/;

const IDENTITY = 'credentials|authenticate|assignRoles|scopes|roles|unnamed';

const IDENTITY_MEMBER = new RegExp(
  String.raw`(?<![\w$.#@])((?:(?:public|protected|private|static|abstract|override|readonly|declare|async|get|set)\s+)*)(${IDENTITY})(?![\w$])(?=\s*[?!(:=;<}\n]|\s*$)`,
  'g',
);

const CONSTRUCTOR_PROPERTY = new RegExp(String.raw`(?:^|,)\s*((?:(?:public|protected|private|override|readonly)\s+)+)(${IDENTITY})(?![\w$])`, 'g');

/** Read in TypeScript alone: JavaScript has no `protected` to write. */
export function publicIdentityMembers(files: readonly { readonly relative: string; readonly source: string }[]): PublicIdentityMember[] {
  const written = files.map(({ relative, source }) => ({ relative, content: blankTokens(source) }));
  const classesOf = actorClassesOf(written.map(({ content }) => content));
  return written
    .filter(({ relative }) => TYPESCRIPT_FILE.test(relative))
    .flatMap(({ relative, content }) =>
      classesOf(content).flatMap((actorClass) =>
        publicMembersOf(actorClass).map(({ member, offset }) => ({ file: relative, line: lineAt(content, offset), actor: actorClass.name, member })),
      ),
    );
}

function publicMembersOf({ body, bodyOffset }: ActorClass): WrittenMember[] {
  const members = blankInsideBrackets(body);
  const declared = [...members.matchAll(IDENTITY_MEMBER)].filter((match) => startsAMember(members.slice(0, match.index)));
  const found = new Map<string, WrittenMember>();
  for (const written of [...declared.flatMap(publicMemberIn), ...constructorPropertiesOf(body, members)]) {
    if (!found.has(written.member)) found.set(written.member, { ...written, offset: bodyOffset + written.offset });
  }
  return [...found.values()];
}

function constructorPropertiesOf(body: string, members: string): WrittenMember[] {
  return [...members.matchAll(/(?<![\w$.#])constructor\s*\(/g)].flatMap((constructor) => {
    const opening = constructor.index + constructor[0].length;
    const parameters = blankInsideBrackets(callArguments(body, opening - 1) ?? '');
    return [...parameters.matchAll(CONSTRUCTOR_PROPERTY)].flatMap(publicMemberIn).map(({ member, offset }) => ({ member, offset: opening + offset }));
  });
}

function publicMemberIn(match: RegExpExecArray): WrittenMember[] {
  const [written, modifiers = '', member = ''] = match;
  return /\b(?:protected|private|static)\b/.test(modifiers) ? [] : [{ member, offset: match.index + written.length - member.length }];
}

/** A name on its own line may also end the value begun above it: it is a member only where that value is over. */
function startsAMember(before: string): boolean {
  const previous = before.trimEnd();
  if (previous === '' || /[;}]$/.test(previous)) return true;
  return before.slice(previous.length).includes('\n') && /(?:[\w$)\]"'`/]|[^=]>)$/.test(previous);
}

/** The members alone: neither their parameters nor what they run. */
function blankInsideBrackets(body: string): string {
  let depth = 0;
  let kept = '';
  for (const char of body) {
    if (')]}'.includes(char)) depth -= 1;
    kept += depth <= 0 || char === '\n' ? char : ' '.repeat(char.length);
    if ('([{'.includes(char)) depth += 1;
  }
  return kept;
}
