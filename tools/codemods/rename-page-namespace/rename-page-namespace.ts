const RETIRED = ['Pages', 'Dom', 'By'];
const PACKAGE = '@semantic-cucumber/cucumber';

// By text and not by the syntax tree: the analysis reads page files as text, so a page quoted in a test source or a
// comment has to follow as well. A name followed by a dot and a letter is never prose: a sentence ends with a space.
// A name quoted after a line break of a string (`\nBy.css`) follows a letter, and is still the name.
// A name spread into an object (`...By.css('main')`) follows dots that are no member access.
const START = String.raw`(?:(?<![\w$.])|(?<=\\[nrt])|(?<=\.\.\.))`;

const MEMBERS: readonly (readonly [RegExp, string])[] = [
  [new RegExp(String.raw`${START}Pages\.(page|layout|wholeScreen)\b`, 'g'), 'UI.$1'],
  [new RegExp(String.raw`${START}Dom\.(?=[a-zA-Z])`, 'g'), 'UI.components.'],
  [new RegExp(String.raw`${START}By\.(?=[a-z])`, 'g'), 'UI.by.'],
];

const IMPORT = /import\s*(type\s*)?\{([^}]*)\}\s*from\s*(['"])([^'"]+)\3/g;

export interface RenamedNamespace {
  readonly content: string;
  readonly renamed: number;
  /** The file takes `Pages`, `Dom` or `By` from a module of its own: which of its uses are the library's is for a person to say. */
  readonly manual: boolean;
}

/** Writes the declaration of pages under `UI`. */
export function renamePageNamespace(source: string): RenamedNamespace {
  if (namesARetiredNameItsOwnWay(source)) return { content: source, renamed: 0, manual: true };
  let renamed = 0;
  let content = source;
  for (const [member, replacement] of MEMBERS) {
    content = content.replace(member, (...matched) => {
      renamed += 1;
      return replacement.replace('$1', String(matched[1]));
    });
  }
  return { content: importingUiOnce(content), renamed, manual: false };
}

// From another module the names are the project's own, and under an alias (`By as B`) their uses are no longer
// spelled `By.`: which uses are the library's is for a person to say.
function namesARetiredNameItsOwnWay(source: string): boolean {
  return [...source.matchAll(IMPORT)].some((matched) => {
    const specifiers = namesOf(matched[2] ?? '');
    if (matched[4] !== PACKAGE) return specifiers.some((name) => RETIRED.includes(name));
    return specifiers.some((name) => RETIRED.some((retired) => name.startsWith(`${retired} as `)));
  });
}

function namesOf(specifiers: string): string[] {
  return specifiers.split(',').map((specifier) => specifier.trim()).filter((specifier) => specifier !== '');
}

function importingUiOnce(source: string): string {
  let imported = /import\s*\{[^}]*\bUI\b[^}]*\}\s*from\s*['"]@semantic-cucumber\/cucumber['"]/.test(source);
  return source.replace(new RegExp(`${IMPORT.source};?(\\n)?`, 'g'), (whole: string, type: string | undefined, specifiers: string, quote: string, module: string) => {
    const names = namesOf(specifiers);
    if (module !== PACKAGE || !names.some((name) => RETIRED.includes(name))) return whole;
    const kept = names.filter((name) => !RETIRED.includes(name));
    const written = imported ? kept : [...kept, 'UI'].sort((first, second) => first.localeCompare(second, 'en', { sensitivity: 'base' }));
    imported = true;
    if (written.length === 0) return '';
    return whole.replace(/\{[^}]*\}/, `{ ${written.join(', ')} }`);
  });
}
