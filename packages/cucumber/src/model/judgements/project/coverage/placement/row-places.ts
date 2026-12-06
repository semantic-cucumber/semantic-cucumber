interface PartedElement {
  readonly role: string;
  readonly container?: string;
  readonly structure?: string;
  readonly choiceOf?: string;
  readonly chain?: string;
  readonly rows?: readonly number[];
  readonly cells?: readonly number[];
  readonly entry?: true;
}

interface ProvenPlace {
  readonly rows: Set<number>;
  readonly cells: Set<number>;
}

/** One screen of a page, with the elements of its inventory. */
export interface PageScreen<Element extends PartedElement> {
  readonly page: string;
  readonly elements: readonly Element[];
}

// Proven once, a row holds on every screen of the page: a screen showing a single row, or a row without one of its
// blocks, parts nothing, and its copies would otherwise keep their names of data.
export function rowPlaces<Element extends PartedElement>(screens: Iterable<PageScreen<Element>>): (page: string, element: Element) => string | undefined {
  const proven = new Map<string, ProvenPlace>();
  for (const { page, elements } of screens) {
    for (const element of elements) {
      if (element.structure === undefined) continue;
      const key = placeKey(page, element);
      const place = proven.get(key) ?? { rows: new Set<number>(), cells: new Set<number>() };
      proven.set(key, place);
      for (const depth of element.rows ?? []) place.rows.add(depth);
      for (const depth of element.cells ?? []) place.cells.add(depth);
    }
  }
  return (page, element) => {
    if (element.structure === undefined || element.choiceOf !== undefined || element.entry === true) return undefined;
    const place = proven.get(placeKey(page, element));
    return place === undefined || place.rows.size === 0 ? undefined : `${element.structure}${blockInRow(element, place)}`;
  };
}

function placeKey(page: string, element: PartedElement): string {
  return `${page}|${element.role}|${element.container ?? ''}|${element.structure ?? ''}`;
}

// A depth that parts rows never designates anything, the row being the copy: only the blocks inside one row do.
function blockInRow(element: PartedElement, place: ProvenPlace): string {
  const blocks = (element.chain ?? '').split('.');
  return [...place.cells]
    .filter((depth) => !place.rows.has(depth))
    .sort((a, b) => a - b)
    .map((depth) => `@${depth}:${blocks[depth] ?? ''}`)
    .join('');
}
