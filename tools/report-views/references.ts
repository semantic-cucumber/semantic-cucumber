import fs from 'node:fs';
import path from 'node:path';
import { differencesBetween } from '../report-paths/json-diff';

export type Screens = Readonly<Record<string, unknown>>;

/** One file a screen: a capture in one file would not be read again, and its reference would be written without reading. */
export function writeReference(folder: string, screens: Screens): void {
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  for (const [screen, view] of Object.entries(screens)) fs.writeFileSync(path.join(folder, `${screen}.json`), `${JSON.stringify(view, null, 1)}\n`);
}

function referenceOf(folder: string): Screens {
  if (!fs.existsSync(folder)) return {};
  return Object.fromEntries(
    fs
      .readdirSync(folder)
      .filter((file) => file.endsWith('.json'))
      .map((file) => [file.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')) as unknown]),
  );
}

const said = (value: unknown): string => (JSON.stringify(value) ?? 'nothing').slice(0, 160);

/** Each value a screen receives that is not the one of the reference, by its path: `home.cards[3].count: 12 → 11`. */
export function departuresFrom(folder: string, screens: Screens, readAs: (screen: unknown) => unknown = (screen) => screen): string[] {
  const reference = referenceOf(folder);
  const names = [...new Set([...Object.keys(screens), ...Object.keys(reference)])].sort();
  return names.flatMap((screen) =>
    differencesBetween(readAs(JSON.parse(JSON.stringify(screens[screen] ?? null))), readAs(reference[screen] ?? null)).map(
      ({ path: at, rebuilt, frozen }) => `${screen}${at === '' ? '' : at.startsWith('[') ? at : `.${at}`}: ${said(frozen)} → ${said(rebuilt)}`,
    ),
  );
}
