/** The diagram's measures: lifelines in columns, one row per exchange, time flowing down. */
const COLUMN_WIDTH = 210;
const MARGIN_X = 115;
export const HEAD_TOP = 14;
export const HEAD_HEIGHT = 48;
export const LIFE_TOP = HEAD_TOP + HEAD_HEIGHT;
export const ROW_HEIGHT = 54;
export const FLOW_TOP = LIFE_TOP + 26;

/** The colour of an exchange, by the family of what it touches. */
const CATEGORY_COLORS: Readonly<Record<string, string>> = {
  'http.in': '#2d6a4f',
  'http.out': '#3a6ea5',
  db: '#9a6a1a',
  'messaging.publish': '#7a4fa0',
  'messaging.consume': '#7a4fa0',
  other: '#6a746b',
};

export function colorOfCategory(category: string): string {
  return CATEGORY_COLORS[category] ?? CATEGORY_COLORS['other']!;
}

export function columnX(index: number): number {
  return MARGIN_X + index * COLUMN_WIDTH;
}

export function diagramWidth(participants: number): number {
  return MARGIN_X * 2 + (participants - 1) * COLUMN_WIDTH;
}

export function diagramHeight(rows: number): number {
  return FLOW_TOP + rows * ROW_HEIGHT + 20;
}

/** A label cut to the room it has, its end marked: the whole label stays in its title. */
export function truncated(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

/** The characters a label between two lifelines has room for, never fewer than sixteen. */
export function labelRoom(fromX: number, toX: number): number {
  return Math.max(16, Math.floor(Math.abs(toX - fromX) / 6.2));
}

/** File names, keys and commands set in code type: in a sentence, they read as plain words. */
const TERMS = /(docker-compose\.yml|semantic-cucumber\.json|command:|environment:|npm start|env\.up|semantic-cucumber run|SEMANTIC_CUCUMBER_TRACE_FILE)/g;

export function termsOf(text: string): readonly { readonly term: boolean; readonly text: string }[] {
  return text
    .split(TERMS)
    .map((part, index) => ({ term: index % 2 === 1, text: part }))
    .filter((part) => part.text !== '');
}
