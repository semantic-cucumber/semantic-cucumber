/** The colours of the mark (logo track A, `docs/mockups/logo-pistes.html`), one set per background. */
interface LogoPalette {
  readonly skin: string;
  readonly flesh: string;
  readonly core: string;
  readonly seed: string;
  readonly ink: string;
  readonly vane: string;
}

const PALETTES: Readonly<Record<'light' | 'dark', LogoPalette>> = {
  light: { skin: '#2d6a4f', flesh: '#d9efc4', core: '#bfe0a3', seed: '#f3fae8', ink: '#1f4d34', vane: '#fff' },
  dark: { skin: '#52b788', flesh: '#1d3b2c', core: '#25503a', seed: '#95d5b2', ink: '#d8f3dc', vane: '#0f1a14' },
};

/** The quill on the cucumber slice, as an inline SVG: one drawing for every page, never a copy. */
export function logoMarkSvg(theme: 'light' | 'dark', attributes = ''): string {
  const { skin, flesh, core, seed, ink, vane } = PALETTES[theme];
  const seedAt = (angle: number): string => `<ellipse cy="-7.5" rx="1.6" ry="2.6"${angle === 0 ? '' : ` transform="rotate(${angle})"`}/>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"${attributes === '' ? '' : ` ${attributes}`}>` +
    `<circle cx="30" cy="34" r="24" fill="${skin}"/><circle cx="30" cy="34" r="20" fill="${flesh}"/><circle cx="30" cy="34" r="12" fill="${core}"/>` +
    `<g transform="translate(30 34)" fill="${seed}">${[0, 60, 120, 180, 240, 300].map(seedAt).join('')}</g>` +
    `<g transform="translate(14 56) rotate(-55)">` +
    `<path d="M10 0 C18 -11 40 -13 53 -3 C43 4 22 6 10 0 Z" fill="${vane}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<path d="M27 -9 L31 -4.5 M40 4 L36.5 0.5" stroke="${ink}" stroke-width="1.4" stroke-linecap="round"/>` +
    `<path d="M0 0 L51 -2" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>` +
    `<path d="M-1 0 L7 -2.2 L7 2.2 Z" fill="${ink}"/></g></svg>`
  );
}

/** The tab's icon of every page: the light mark, whose dark rind reads on a light tab bar as on a dark one. */
export const FAVICON_LINK = `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(logoMarkSvg('light'))}">`;

/** The mark for an `<img>` of the dark pages (the map of services). */
export const DARK_LOGO_DATA_URI = `data:image/svg+xml,${encodeURIComponent(logoMarkSvg('dark'))}`;
