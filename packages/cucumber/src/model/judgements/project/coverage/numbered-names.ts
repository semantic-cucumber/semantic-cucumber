// A separator of thousands keeps one number whole: a counter going from 999 to « 1 000 » stays the same element.
const NUMBER = /\p{Nd}+(?:[,.   ]\p{Nd}{3})*/gu;

/** The name with each of its numbers masked: what stays of a name whose number changes from screen to screen. */
export function maskedNumbers(name: string): string {
  return name.replace(NUMBER, '#');
}

interface Placed {
  readonly role: string;
  readonly name: string;
  readonly container?: string;
  readonly structure?: string;
  readonly choiceOf?: string;
}

/**
 * The elements one name with a changing number designates: at the same place, the same name once its numbers are
 * masked, under at least two numbers, and never two of them on one screen, since names seen together are distinct
 * commands (a pagination the page agent could not tell, a toolbar). Gives the key of an element's class, or none.
 */
export function numberedClasses(screens: Iterable<readonly Placed[]>): (element: Placed) => string | undefined {
  const keyOf = (element: Placed): string => `${element.role}|${element.container ?? ''}|${element.structure ?? ''}|${maskedNumbers(element.name)}`;
  const names = new Map<string, Set<string>>();
  const seenTogether = new Set<string>();
  for (const screen of screens) {
    const shown = new Map<string, string>();
    for (const element of screen) {
      if (element.structure === undefined || element.choiceOf !== undefined) continue;
      const key = keyOf(element);
      if (shown.has(key) && shown.get(key) !== element.name) seenTogether.add(key);
      shown.set(key, element.name);
      names.set(key, (names.get(key) ?? new Set()).add(element.name));
    }
  }
  return (element) => {
    if (element.structure === undefined || element.choiceOf !== undefined) return undefined;
    const key = keyOf(element);
    return !seenTogether.has(key) && (names.get(key)?.size ?? 0) >= 2 ? key : undefined;
  };
}

const VARYING = '‹…›';

/** The names of one class, each number they do not share marked as varying: « Order o-1001 » and « Order o-1002 » read « Order o-‹…› ». */
export function nameOfNumbered(names: readonly string[]): string {
  const first = names[0] ?? '';
  const numbersOf = names.map((name) => name.match(NUMBER) ?? []);
  let rank = 0;
  const marked = first.replace(NUMBER, (number) => {
    const shared = numbersOf.every((numbers) => numbers[rank] === number);
    rank += 1;
    return shared ? number : VARYING;
  });
  // Numbers that vary side by side (« 0001-0003 ») read as one varying part.
  return marked.replace(/‹…›(?:[^\p{L}\p{Nd}\s]+‹…›)+/gu, VARYING);
}

/** What every name says around its varying part, cut at a word. Names sharing nothing read as the first one. */
export function nameOfVariants(names: readonly string[]): string {
  const head = commonStart(names);
  const tail = reversed(commonStart(names.map((name) => reversed(name.slice(head.length)))));
  if (head.trim() === '' && tail.trim() === '') return `${names[0] ?? ''} ${VARYING}`;
  return [head.trim(), VARYING, tail.trim()].filter((part) => part !== '').join(' ');
}

function commonStart(names: readonly string[]): string {
  if (names.length === 0) return '';
  let common = names.reduce((prefix, name) => {
    let end = 0;
    while (end < prefix.length && prefix[end] === name[end]) end += 1;
    return prefix.slice(0, end);
  });
  if (!names.every((name) => name === common || /\s/u.test(name[common.length] ?? ' '))) common = common.slice(0, common.lastIndexOf(' ') + 1);
  return common;
}

function reversed(text: string): string {
  return [...text].reverse().join('');
}

// The page agent writes it, the judgement reads it: one name on both sides of the page.
export const PAGINATION = 'pages:';

// A screen showing a single page of a pagination shows a number without neighbours: the page agent cannot tell it is a
// page, the screens where the pagination showed several can.
export function paginationsOfPages(screens: Iterable<{ readonly page: string; readonly elements: readonly Placed[] }>): (page: string, element: Placed) => string | undefined {
  const keyOf = (page: string, element: Placed): string => `${page}|${element.role}|${element.container ?? ''}|${element.structure ?? ''}|${maskedNumbers(element.name)}`;
  const proven = new Map<string, string>();
  for (const { page, elements } of screens) {
    for (const element of elements) if (element.choiceOf?.startsWith(PAGINATION) === true) proven.set(keyOf(page, element), element.choiceOf);
  }
  return (page, element) => element.choiceOf ?? (element.structure === undefined ? undefined : proven.get(keyOf(page, element)));
}
