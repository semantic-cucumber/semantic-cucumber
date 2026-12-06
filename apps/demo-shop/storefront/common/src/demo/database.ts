import type { ProductStatus } from '../catalog-api';
import type { Address } from '../customers-api';
import type { OrderStatus } from '../orders-api';
import type { Review, Stars } from '../reviews-api';
import type { ShipmentStatus } from '../shipping-api';

export interface DemoAccount {
  readonly id: string;
  readonly email: string;
  readonly password: string;
  readonly name: string;
  readonly kind: 'customer' | 'merchandiser';
  addresses: Address[];
}

export interface DemoProduct {
  readonly sku: string;
  readonly name: string;
  readonly category: string;
  price: number;
  status: ProductStatus;
  readonly image?: string;
  readonly images?: readonly string[];
  readonly description?: string;
  available: number;
  expectedBack?: string;
}

export interface DemoOrder {
  readonly id: string;
  readonly customer: string;
  readonly sku: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly giftWrap: boolean;
  readonly placedAt: number;
  status: OrderStatus;
  hidden: boolean;
}

export interface DemoShipment {
  readonly id: string;
  readonly orderId: string;
  readonly customer: string;
  status: ShipmentStatus;
  trackingNumber: string | null;
  /** When the parcel leaves, then when it arrives: the clock of the demo moves it on its own. */
  readonly dueToShipAt: number;
  readonly dueToArriveAt: number;
}

export interface DemoReviews {
  /** Ratings given before the demo started, beyond the written reviews kept here. */
  readonly earlierRatings: Record<`${Stars}`, number>;
  reviews: Review[];
}

export interface DemoStockAlert {
  readonly id: string;
  readonly sku: string;
  readonly email: string;
  readonly categoryDeals: boolean;
}

export interface DemoDatabase {
  readonly version: number;
  accounts: DemoAccount[];
  products: DemoProduct[];
  reviews: { sku: string; entry: DemoReviews }[];
  orders: DemoOrder[];
  shipments: DemoShipment[];
  alerts: DemoStockAlert[];
  sequence: number;
}

/** Bumped when the seed changes shape: a browser holding an older one starts again from the new seed. */
export const DATABASE_VERSION = 2;
export const DATABASE_KEY = 'demo-shop:database';

export const SHIP_AFTER_MS = 20_000;
export const ARRIVE_AFTER_MS = 60_000;

/** The only storage the demo needs: localStorage in the browser, a map in the tests. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadDatabase(store: KeyValueStore, now: number): DemoDatabase {
  const stored = store.getItem(DATABASE_KEY);
  if (stored !== null) {
    try {
      const parsed = JSON.parse(stored) as DemoDatabase;
      if (parsed.version === DATABASE_VERSION) return parsed;
    } catch {
      // An unreadable database is replaced by a fresh seed, as a first visit would get.
    }
  }
  const seeded = seedDatabase(now);
  saveDatabase(store, seeded);
  return seeded;
}

export function saveDatabase(store: KeyValueStore, database: DemoDatabase): void {
  store.setItem(DATABASE_KEY, JSON.stringify(database));
}

export function nextId(database: DemoDatabase, prefix: string): string {
  database.sequence += 1;
  return `${prefix}-${database.sequence}`;
}

const DAY_MS = 86_400_000;

function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

const photo = (name: string): string => `/assets/products/${name}.webp`;
const photos = (sku: string): string[] => [photo(sku), `/assets/products/details/${sku}-detail.webp`, `/assets/products/details/${sku}-closeup.webp`];

const DESCRIPTIONS: Readonly<Record<string, string>> = {
  'desk-lamp': 'A steady, warm light for long evenings. Steel arm, linen shade, E27 bulb included.',
  'reading-light': 'Oak tripod, cotton drum shade: a soft pool of light beside the armchair.',
  'floor-lamp': 'Slim brushed-brass stem and an opal glass head that lights the wall, not your eyes.',
  'arc-lamp': 'Three copper domes on a sweeping arc, to light the table from the corner of the room.',
  'light-column': 'Solid oak with a built-in LED strip, 120 cm tall. Dimmable, foot switch.',
  'office-chair': 'Moulded seat on a five-star base: it turns, it rolls, it keeps your back straight.',
  'desk-chair': 'Wool-blend upholstery on oak legs, for a desk that is also part of the living room.',
  'shell-chair': 'The classic moulded shell on wooden legs. Light, stackable, easy to wipe.',
  'mesh-chair': 'Breathable mesh back, adjustable lumbar support and headrest, 4D armrests.',
  'saddle-chair': 'A saddle seat in cognac leather that tilts you forward and keeps you moving.',
  'spiral-notebook': 'A5, 160 pages of dotted 100 g paper on a steel spiral that lies flat.',
  'notes-notebook': 'A soft-cover notebook for everyday notes, 96 lined pages, two bookmarks.',
  'lined-notebook': 'A4 lined pad, 120 g paper that takes fountain pen ink without bleeding.',
  'dotted-notebook': 'Linen hardcover, 5 mm dot grid, numbered pages and an index.',
};

function product(sku: string, name: string, category: string, price: number, available: number, extra: Partial<DemoProduct> = {}): DemoProduct {
  return { sku, name, category, price, status: 'ON_SALE', image: photo(sku), images: photos(sku), description: DESCRIPTIONS[sku], available, ...extra };
}

function ratings(five: number, four: number, three: number, two: number, one: number): Record<`${Stars}`, number> {
  return { '5': five, '4': four, '3': three, '2': two, '1': one };
}

function review(author: string, rating: Stars, comment: string, now: number, daysAgo: number): Review {
  return { author, rating, comment, postedAt: dayOf(now - daysAgo * DAY_MS) };
}

/** A shop that looks lived in: three full aisles, some of it sold out, people who already bought and wrote. */
export function seedDatabase(now: number): DemoDatabase {
  const products: DemoProduct[] = [
    product('desk-lamp', 'Desk lamp', 'lamps', 2400, 12),
    product('reading-light', 'Reading light', 'lamps', 3500, 8),
    product('floor-lamp', 'Floor lamp', 'lamps', 8990, 3),
    product('arc-lamp', 'Arc lamp', 'lamps', 14900, 5),
    product('light-column', 'Light column', 'lamps', 11900, 0, { expectedBack: dayOf(now + 21 * DAY_MS) }),
    product('office-chair', 'Office chair', 'chairs', 15000, 6),
    product('desk-chair', 'Upholstered desk chair', 'chairs', 12900, 4),
    product('shell-chair', 'Shell chair', 'chairs', 6900, 10),
    product('mesh-chair', 'Ergonomic mesh chair', 'chairs', 23900, 0),
    product('saddle-chair', 'Saddle task chair', 'chairs', 18900, 2),
    product('spiral-notebook', 'Spiral notebook', 'notebooks', 900, 40),
    product('notes-notebook', 'Notes notebook', 'notebooks', 1200, 25),
    product('lined-notebook', 'Lined notebook', 'notebooks', 1400, 30),
    product('dotted-notebook', 'Dotted notebook', 'notebooks', 1600, 0, { expectedBack: dayOf(now + 10 * DAY_MS) }),
    { sku: 'brass-lamp', name: 'Brass lamp', category: 'lamps', price: 6900, status: 'DRAFT', available: 0 },
  ];
  const reviewed = (sku: string, earlierRatings: Record<`${Stars}`, number>, reviews: Review[]) => ({ sku, entry: { earlierRatings, reviews } });
  return {
    version: DATABASE_VERSION,
    accounts: [
      {
        id: 'c-1',
        email: 'alice@demo-shop.test',
        password: 'demo',
        name: 'Alice Martin',
        kind: 'customer',
        addresses: [
          { id: 'a-1', line: '12 rue des Lilas', postalCode: '75011', city: 'Paris', preference: 'DEFAULT' },
          { id: 'a-2', line: '4 quai Rambaud', postalCode: '69002', city: 'Lyon', preference: 'OTHER' },
        ],
      },
      { id: 'c-2', email: 'merch@demo-shop.test', password: 'demo', name: 'Marc Hand', kind: 'merchandiser', addresses: [] },
    ],
    products,
    reviews: [
      reviewed('desk-lamp', ratings(104, 14, 4, 1, 0), [
        review('Chloé', 5, 'Bright enough to read, soft enough for the evening. The arm holds its position.', now, 2),
        review('Marc', 4, 'Nice build. I needed an extension cord to reach the socket.', now, 8),
        review('Inès', 5, 'Second one bought: one for the desk, one for the bedside.', now, 21),
      ]),
      reviewed('reading-light', ratings(41, 9, 2, 0, 0), [review('Paul', 5, 'Warm and even light, no glare on the page.', now, 5)]),
      reviewed('floor-lamp', ratings(18, 6, 3, 1, 1), [review('Sofia', 4, 'Elegant. The switch is a little hard to reach.', now, 12)]),
      reviewed('arc-lamp', ratings(27, 4, 1, 0, 0), [review('Hugo', 5, 'Lights the whole table from the corner of the room.', now, 3)]),
      reviewed('light-column', ratings(30, 7, 2, 0, 0), [review('Léa', 5, 'A sculpture that happens to give light.', now, 30)]),
      reviewed('office-chair', ratings(52, 18, 5, 2, 1), [
        review('Nina', 5, 'My back thanks me after a full day of calls.', now, 4),
        review('Omar', 3, 'Comfortable, but the armrests do not go low enough.', now, 15),
      ]),
      reviewed('mesh-chair', ratings(64, 11, 2, 1, 0), [review('Jules', 5, 'Worth waiting for the restock.', now, 9)]),
      reviewed('spiral-notebook', ratings(88, 20, 6, 1, 0), [review('Emma', 5, 'The paper takes fountain pen ink without bleeding.', now, 6)]),
      reviewed('notes-notebook', ratings(23, 9, 1, 0, 0), []),
    ],
    orders: [
      { id: 'o-1001', customer: 'alice@demo-shop.test', sku: 'desk-lamp', quantity: 1, unitPrice: 2400, giftWrap: false, placedAt: now - 9 * DAY_MS, status: 'CONFIRMED', hidden: false },
      { id: 'o-1002', customer: 'alice@demo-shop.test', sku: 'notes-notebook', quantity: 3, unitPrice: 1200, giftWrap: true, placedAt: now - DAY_MS, status: 'CONFIRMED', hidden: false },
    ],
    shipments: [
      { id: 's-1001', orderId: 'o-1001', customer: 'alice@demo-shop.test', status: 'DELIVERED', trackingNumber: 'DS48213977', dueToShipAt: now - 8 * DAY_MS, dueToArriveAt: now - 7 * DAY_MS },
      { id: 's-1002', orderId: 'o-1002', customer: 'alice@demo-shop.test', status: 'HANDED_OVER', trackingNumber: 'DS48215140', dueToShipAt: now - DAY_MS, dueToArriveAt: now + 2 * DAY_MS },
    ],
    alerts: [],
    sequence: 1002,
  };
}
