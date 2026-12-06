/** The categories the home page opens the catalog on, each with its line. */
export const HOME_TILES: readonly { readonly slug: string; readonly label: string; readonly tagline: string; readonly image: string }[] = [
  { slug: 'lamps', label: 'Lamps', tagline: 'Light that works as late as you do', image: '/assets/products/reading-light.webp' },
  { slug: 'chairs', label: 'Chairs', tagline: 'Sit well, all day long', image: '/assets/products/office-chair.webp' },
  { slug: 'notebooks', label: 'Notebooks', tagline: 'Paper for the ideas that matter', image: '/assets/products/notes-notebook.webp' },
];

/** The photo the home page opens on. */
export const HOME_PHOTO = '/assets/home/hero.webp';
