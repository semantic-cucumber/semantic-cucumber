import { argumentsUntilClose, readConstantValues } from '../sources/constant-values';
import type { ProjectSources } from '../sources/project-sources';
import { blankComments, lineAt } from '../sources/source-text';
import type { UnreadValue } from '../sources/written-values';
import { IDENT } from './actions';
import { afterTypeArguments } from './system-sites';

export interface ActorPropertyDeclaration {
  /** The constant's name, the link to the `Given.ActorHasProperty(…, X)` that uses it. */
  readonly name: string;
  /** The constructor's first argument. */
  readonly label: string;
}

/** The facts a source declares, and the names it could not read. */
export interface ActorPropertyReading {
  readonly declarations: readonly ActorPropertyDeclaration[];
  readonly unread: readonly UnreadValue[];
}

/**
 * The name is followed to its constant as for a role, so `Given.ActorHasProperty('…', theConstant)` resolves
 * to the fact without running.
 */
export function readActorProperties(
  source: string,
  located: { readonly file: string; readonly relative: string; readonly sources?: ProjectSources } = { file: '', relative: '' },
): ActorPropertyReading {
  const content = blankComments(source);
  const opening = new RegExp(String.raw`(?:const|let|var)\s+(${IDENT})\s*(?::[^=;]+)?=\s*new\s+ActorProperty\b`, 'gu');
  const declarations: ActorPropertyDeclaration[] = [];
  const unread: UnreadValue[] = [];
  let match: RegExpExecArray | null;
  while ((match = opening.exec(content)) !== null) {
    const call = afterTypeArguments(content, match.index + match[0].length);
    if (content[call] !== '(') continue;
    const [nameArgument] = argumentsUntilClose(content, call + 1);
    if (match[1] === undefined || nameArgument === undefined) continue;
    const reading = readConstantValues(nameArgument.text, located.file, source, located.sources);
    if (reading.kind === 'values' && reading.values.length === 1) {
      declarations.push({ name: match[1], label: reading.values[0]! });
    } else {
      const cause = reading.kind === 'call' ? 'call' : 'unfollowed';
      unread.push({ file: located.relative, line: lineAt(content, nameArgument.offset), expression: nameArgument.text, cause });
    }
  }
  return { declarations, unread };
}
