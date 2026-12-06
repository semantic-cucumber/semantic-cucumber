export interface Order {
  id: string;
  sku: string;
  quantity: number;
  status: string;
  placedAt: Date;
  lines: { sku: string; price: number }[];
}

export function someOrders(): Order[] {
  return [
    { id: 'o-1', sku: 'MUG-01', quantity: 2, status: 'PAID', placedAt: new Date('2026-03-02T09:00:00Z'), lines: [{ sku: 'MUG-01', price: 12 }] },
    {
      id: 'o-2',
      sku: 'LAMP-03',
      quantity: 1,
      status: 'PAID',
      placedAt: new Date('2026-03-02T10:00:00Z'),
      lines: [
        { sku: 'LAMP-03', price: 40 },
        { sku: 'BULB-01', price: 3 },
      ],
    },
    { id: 'o-3', sku: 'MUG-01', quantity: 1, status: 'CANCELLED', placedAt: new Date('2026-03-03T08:00:00Z'), lines: [] },
  ];
}

export function frozenDeep<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !(value instanceof Date)) {
    for (const part of Object.values(value)) frozenDeep(part);
    Object.freeze(value);
  }
  return value;
}
