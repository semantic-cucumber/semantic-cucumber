import { describe, expect, it } from 'vitest';
import { ColumnNames } from '../../src/sql/column-names';
import { SliceObservable } from '../../src/sql/slice';
import type { Row } from '../../src/sql/clients/sql-client';

type StockEntry = { warehouseId: string; binCode: string | null; supplierId: string };

const names = new ColumnNames<StockEntry>({ warehouseId: 'warehouse_id', binCode: 'bin_code', supplierId: 'supplier_id' });

describe('the columns a view declares', () => {
  it('reads a row as an entry named in properties', () => {
    expect(names.toProperties({ warehouse_id: 'W1', bin_code: 'B1', supplier_id: 'S1' })).toEqual({
      warehouseId: 'W1',
      binCode: 'B1',
      supplierId: 'S1',
    });
  });

  it('writes an entry back in its columns', () => {
    expect(names.toColumns({ warehouseId: 'W1', supplierId: 'S1' })).toEqual({ warehouse_id: 'W1', supplier_id: 'S1' });
  });

  it('keeps a column no property names as it is, both ways', () => {
    expect(names.toProperties({ warehouse_id: 'W1', created_at: 1 })).toEqual({ warehouseId: 'W1', created_at: 1 });
    expect(names.toColumns({ created_at: 1 } as Partial<StockEntry>)).toEqual({ created_at: 1 });
  });

  it('filters on the column of the property a where names, following a JSON path past it', () => {
    const json = new ColumnNames<{ payload: unknown; supplierId: string }>({ payload: 'raw_payload', supplierId: 'supplier_id' });

    expect(json.whereInColumns({ supplierId: 'S1', 'payload.status': 'OK' })).toEqual({
      supplier_id: 'S1',
      'raw_payload.status': 'OK',
    });
  });

  it('changes nothing when no column is declared', () => {
    const none = new ColumnNames<Row>();

    expect(none.toProperties({ warehouse_id: 'W1' })).toEqual({ warehouse_id: 'W1' });
    expect(none.whereInColumns({ warehouse_id: 'W1' })).toEqual({ warehouse_id: 'W1' });
  });
});

describe('a slice seen in properties', () => {
  function sliceOver(rows: () => Row[]) {
    return new SliceObservable<Row>('mysql:stock_entry', async () => rows(), undefined, async () => '1:42');
  }

  it('measures entries, identified by the key named in properties', async () => {
    let rows: Row[] = [{ warehouse_id: 'W1', bin_code: 'old', supplier_id: 'S1' }];
    const slice = names.renamedSlice(sliceOver(() => rows), 'warehouseId');

    const mark = await slice.mark();
    rows = [{ warehouse_id: 'W1', bin_code: 'new', supplier_id: 'S1' }];
    const delta = await slice.since(mark);

    expect(mark).toEqual([{ warehouseId: 'W1', binCode: 'old', supplierId: 'S1' }]);
    expect(delta).toEqual({
      created: [],
      removed: [],
      updated: [
        {
          before: { warehouseId: 'W1', binCode: 'old', supplierId: 'S1' },
          after: { warehouseId: 'W1', binCode: 'new', supplierId: 'S1' },
        },
      ],
    });
  });

  it('keeps the name and the cheap change signal of the slice it reads', async () => {
    const slice = names.renamedSlice(sliceOver(() => []));

    expect(slice.name).toBe('mysql:stock_entry');
    await expect(slice.fingerprint?.()).resolves.toBe('1:42');
  });
});
