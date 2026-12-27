import { balanced, IDENT, QUALIFIED_IDENT } from './actions';
import { blankComments, lineAt, TYPE_ARGUMENTS } from '../sources/source-text';
import { PAGE_SPELLING } from '../../vocabulary/page-spelling';

export interface DeclarationSite {
  readonly name: string;
  readonly file: string;
  /** 0-based, as an editor counts. */
  readonly line: number;
}

export interface DeclarationSites {
  readonly useCases: readonly DeclarationSite[];
  readonly classes: readonly DeclarationSite[];
  /** The `actors` map `initSemantics` registers the actor types with. */
  readonly actorRosters: readonly DeclarationSite[];
  /** Each actor type of those maps, named as the phrases name it. */
  readonly actorEntries: readonly DeclarationSite[];
  /** Each page and layout: what a use case of the screen opens, what a Then reads on the screen. */
  readonly pages: readonly DeclarationSite[];
  /** Each event constant: where a step delivering it imports it from. */
  readonly events: readonly DeclarationSite[];
}

const USE_CASE = new RegExp(String.raw`(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*UseCases\.create${TYPE_ARGUMENTS}\s*\(`, 'gu');
const PAGE = new RegExp(String.raw`(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*${PAGE_SPELLING}(?:page|layout)\s*\(`, 'gu');
const EVENT = /(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*Messages\.create\b/gu;
const CLASS = /\bclass\s+([\p{L}_$][\p{L}\p{N}_$]*)\s+extends\b/gu;
const ACTOR_ROSTER = /\b(actors)\s*:\s*\{/gu;
const ACTOR_ENTRY = new RegExp(String.raw`('[^']+'|"[^"]+"|${IDENT})\s*:\s*${QUALIFIED_IDENT}`, 'gu');
/** The class of the actor injected by default, never a type a phrase names. */
const RESERVED_DEFAULT = 'default';

/** Where a file declares its use cases and its classes: what an editor leads to from a name. */
export function readDeclarationSites(file: string, source: string): DeclarationSites {
  const content = blankComments(source);
  return {
    useCases: sitesOf(USE_CASE, content, file),
    classes: sitesOf(CLASS, content, file),
    actorRosters: sitesOf(ACTOR_ROSTER, content, file),
    actorEntries: actorEntrySites(content, file),
    pages: sitesOf(PAGE, content, file),
    events: sitesOf(EVENT, content, file),
  };
}

function actorEntrySites(content: string, file: string): DeclarationSite[] {
  return [...content.matchAll(ACTOR_ROSTER)].flatMap((roster) => {
    const opening = (roster.index ?? 0) + roster[0].length - 1;
    const body = balanced(content, opening) ?? '';
    return [...body.matchAll(ACTOR_ENTRY)]
      .map((entry) => ({ name: (entry[1] ?? '').replace(/^['"]|['"]$/g, ''), file, line: lineAt(content, opening + 1 + (entry.index ?? 0)) - 1 }))
      .filter((site) => site.name !== RESERVED_DEFAULT);
  });
}

function sitesOf(pattern: RegExp, content: string, file: string): DeclarationSite[] {
  return [...content.matchAll(pattern)].map((match) => ({ name: match[1] ?? '', file, line: lineAt(content, match.index ?? 0) - 1 }));
}
