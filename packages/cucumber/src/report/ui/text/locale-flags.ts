import { capitalizeFirst } from '../../../support/text/capitalize-first';

/**
 * The flag of each language, shared by the report's gear and the homes' menu. A flag stands for the language, not
 * a country: English shows the Union Jack, as readers expect. Inline SVG, because flag emoji do not render on Windows.
 */
export const LOCALE_FLAGS: Readonly<Record<string, string>> = {
  en: '<svg class="locale-flag" viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="60" height="30" fill="#012169"/><path d="M0 0l60 30M60 0L0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l60 30M60 0L0 30" stroke="#C8102E" stroke-width="2"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></svg>',
  fr: '<svg class="locale-flag" viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true"><rect width="1" height="2" fill="#002395"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#ED2939"/></svg>',
};

/** A language without a flag shows its code instead. */
export function localeFlag(code: string): string {
  return LOCALE_FLAGS[code] ?? `<span class="locale-flag locale-flag-code" aria-hidden="true">${code.toUpperCase()}</span>`;
}

/** Each language named in itself: a reader who cannot read the current one still finds their own. */
export function languageName(code: string): string {
  const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
  return capitalizeFirst(name);
}
