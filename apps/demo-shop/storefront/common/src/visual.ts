/** A product's tint among the four of the shop, the same for a product wherever it is shown. */
export function visualVariant(sku: string): number {
  let sum = 0;
  for (const character of sku) sum = (sum + character.charCodeAt(0)) % 997;
  return sum % 4;
}

/**
 * The photo a product is shown with, or null when it has none: then its tinted drawing shows. Only a path the shop
 * serves or an https address is taken, so a catalog answer cannot point the page anywhere else.
 */
export function productPhoto(image: unknown): string | null {
  if (typeof image !== 'string') return null;
  return image.startsWith('/') || image.startsWith('https://') ? image : null;
}

/** The photos of a product's gallery: those catalog lists that the page may show, or its single photo, or none. */
export function productGallery(product: { readonly image?: unknown; readonly images?: unknown }): string[] {
  const listed = Array.isArray(product.images) ? product.images.map(productPhoto).filter((photo): photo is string => photo !== null) : [];
  if (listed.length > 0) return listed;
  const single = productPhoto(product.image);
  return single === null ? [] : [single];
}
