import type { Listed, CatalogText } from '../../../../support/view-text';
import type { MapFacts } from './gestures/map-facts';

/** A wording counted by its forms for one and for more, the second's number left for the map to write. */
export interface Counted {
  readonly counted: CatalogText;
}

/** The words the map says, as its data holds them: keys of the catalog, the parameters it fills kept between braces. */
export type MapWordKeys = { readonly [word: string]: CatalogText | Counted | MapWordKeys };

/** What the map reads at each choice of the reader, its words keyed; the rest is the data Node worked out. */
export type MapData = Readonly<Record<string, unknown>> & {
  readonly words: MapWordKeys;
};

function isText(value: unknown): value is CatalogText | Listed {
  if (typeof value !== 'object' || value === null) return false;
  const fields = Object.keys(value);
  const shownText = typeof (value as { key?: unknown }).key === 'string' && fields.every((field) => field === 'key' || field === 'params');
  const listedText = typeof (value as { as?: unknown }).as === 'string' && Array.isArray((value as { list?: unknown }).list) && fields.length === 2;
  return shownText || listedText;
}

function isCounted(value: unknown): value is Counted {
  return typeof value === 'object' && value !== null && Object.keys(value).length === 1 && isText((value as { counted?: unknown }).counted);
}

// Said with two counts that take the same plural form, the wording differs only where it writes the count: any other
// digit of the catalog's text stays as written.
function countTemplate(text: CatalogText, translate: (text: CatalogText | Listed) => string): string {
  const withTwo = translate({ ...text, params: { ...text.params, count: 2 } });
  const withThree = translate({ ...text, params: { ...text.params, count: 3 } });
  let prefix = 0;
  while (prefix < withTwo.length && withTwo[prefix] === withThree[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < withTwo.length - prefix && withTwo[withTwo.length - 1 - suffix] === withThree[withThree.length - 1 - suffix]) suffix += 1;
  return `${withTwo.slice(0, prefix)}{count}${withTwo.slice(withTwo.length - suffix)}`;
}

/**
 * Every text of a value said, the rest kept: a counted form keeps its number to write, `{count}` where the catalog
 * writes the count. What Node worked out for the map, read in the reader's language.
 */
export function textsTranslated(value: unknown, translate: (text: CatalogText | Listed) => string): unknown {
  if (isText(value)) return translate(value);
  if (isCounted(value)) return countTemplate(value.counted, translate);
  if (Array.isArray(value)) return value.map((item) => textsTranslated(item, translate));
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([name, field]) => [name, textsTranslated(field, translate)]));
  return value;
}

/** The map's data as its gestures read it, its texts said. */
export function mapDataTranslated(data: MapData, translate: (text: CatalogText | Listed) => string): MapFacts {
  const texts = Object.fromEntries(SAYING.map((field) => [field, textsTranslated(data[field], translate)]));
  return { ...data, ...texts } as unknown as MapFacts;
}

/** The parts of the data that hold texts: the others are names and places, which a service may happen to call `key`. */
const SAYING = ['proofs', 'calls', 'incoming', 'uncalled', 'holes', 'holesTitle', 'holesCount', 'holesCountOf', 'holesSaid', 'causes', 'words'] as const;
