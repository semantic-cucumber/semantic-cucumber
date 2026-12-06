import { describe, expect, it } from 'vitest';
import { productGallery, productPhoto, visualVariant } from '../../common/src/visual';

describe("a product's tint", () => {
  it('is one of four', () => {
    for (const sku of ['desk-lamp', 'floor-lamp', 'reading-light', 'a', '']) {
      expect([0, 1, 2, 3]).toContain(visualVariant(sku));
    }
  });

  it('is the same each time for the same product', () => {
    expect(visualVariant('desk-lamp')).toBe(visualVariant('desk-lamp'));
  });

  it('differs between products', () => {
    const tints = new Set(['desk-lamp', 'floor-lamp', 'reading-light', 'desk-lamp-mini', 'office-chair'].map(visualVariant));
    expect(tints.size).toBeGreaterThan(1);
  });
});

describe("a product's photo", () => {
  it('is a path the shop serves', () => {
    expect(productPhoto('/assets/products/desk-lamp.webp')).toBe('/assets/products/desk-lamp.webp');
  });

  it('is an https address', () => {
    expect(productPhoto('https://images.example/desk-lamp.webp')).toBe('https://images.example/desk-lamp.webp');
  });

  it('is none when catalog gives none, or something else than a served path', () => {
    expect(productPhoto(undefined)).toBeNull();
    expect(productPhoto('')).toBeNull();
    expect(productPhoto('javascript:alert(1)')).toBeNull();
    expect(productPhoto('http://plain.example/lamp.webp')).toBeNull();
    expect(productPhoto(42)).toBeNull();
  });
});

describe("a product's gallery", () => {
  it('is every photo catalog lists, the main one first', () => {
    expect(productGallery({ images: ['/assets/a.webp', '/assets/b.webp'], image: '/assets/a.webp' })).toEqual(['/assets/a.webp', '/assets/b.webp']);
  });

  it('leaves out what is not a photo the page may show', () => {
    expect(productGallery({ images: ['/assets/a.webp', 'javascript:alert(1)', 3] })).toEqual(['/assets/a.webp']);
  });

  it('is the single photo when catalog lists none, and empty without any', () => {
    expect(productGallery({ image: '/assets/a.webp' })).toEqual(['/assets/a.webp']);
    expect(productGallery({ images: [] , image: '/assets/a.webp' })).toEqual(['/assets/a.webp']);
    expect(productGallery({})).toEqual([]);
  });
});
