/** An element a page draws: its classes, its attributes by name and what it holds. */
export interface DrawnElement {
  readonly classes: readonly string[];
  readonly attributes: Readonly<Record<string, string>>;
  /** What the element holds, its own closing tag left out. */
  readonly body: string;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

function unescapeHtml(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity: string) => ENTITIES[entity]!);
}

function attributesOf(openingTag: string): Record<string, string> {
  return Object.fromEntries([...openingTag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [name!, unescapeHtml(value!)]));
}

function bodyFrom(html: string, start: number, tag: string): string {
  const tags = new RegExp(`<${tag}[\\s>]|</${tag}>`, 'g');
  let depth = 1;
  for (const found of html.slice(start).matchAll(tags)) {
    depth += found[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return html.slice(start, start + found.index);
  }
  return html.slice(start);
}

/**
 * The elements of that tag whose first class is the one asked for, read by the names of their attributes: the
 * attributes the report adds to an element over time, such as the ids of its gestures or of its guard, change nothing.
 */
export function drawnElements(html: string, tag: string, className: string): readonly DrawnElement[] {
  const opening = new RegExp(`<${tag}\\s[^>]*>`, 'g');
  return [...html.matchAll(opening)].flatMap((found) => {
    const attributes = attributesOf(found[0]);
    const classes = (attributes['class'] ?? '').split(/\s+/).filter((name) => name !== '');
    if (classes[0] !== className) return [];
    return [{ classes, attributes, body: bodyFrom(html, found.index + found[0].length, tag) }];
  });
}

/** The text of the first child element of that tag, the one carrying that class when one is asked for. */
export function childText(body: string, tag: string, className?: string): string | undefined {
  for (const [, openingAttributes, text] of body.matchAll(new RegExp(`<${tag}((?:\\s[^>]*)?)>([^<]*)</${tag}>`, 'g'))) {
    const classes = (attributesOf(openingAttributes!)['class'] ?? '').split(/\s+/);
    if (className === undefined || classes.includes(className)) return unescapeHtml(text!);
  }
  return undefined;
}

/** The JSON a script of the page holds, found by its id; the answer of the server when the page holds no such script. */
export function embeddedJson(page: string, id: string): unknown {
  const embedded = new RegExp(`<script\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</script>`).exec(page);
  if (embedded === null) throw new Error(`The page embeds no ${id}; it begins with: ${page.slice(0, 200)}`);
  return JSON.parse(embedded[1]!);
}
