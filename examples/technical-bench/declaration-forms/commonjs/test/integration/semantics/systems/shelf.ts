import { Systems, table } from '@semantic-cucumber/system';

const nameOfTheShelf = (): string => 'db:shelf';

export const shelf = Systems.SqlDatabase.create({
  name: nameOfTheShelf(),
  tables: { aliased: table<{ id: string; sku: string }>('aliased', { key: 'id' }) },
});
