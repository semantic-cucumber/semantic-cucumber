import { describe, expect, it } from 'vitest';
import { columnTypeOfSql } from '../../src/sql/column-types';

describe('the type family of a SQL column, as a seed reads it', () => {
  it.each([
    ['tinyint(1)', 'boolean'],
    ['boolean', 'boolean'],
    ['tinyint(4)', 'number'],
    ['int', 'number'],
    ['bigint unsigned', 'number'],
    ['decimal(10,2)', 'number'],
    ['double precision', 'number'],
    ['json', 'json'],
    ['jsonb', 'json'],
    ['datetime(3)', 'date'],
    ['timestamp without time zone', 'date'],
    ['date', 'date'],
    ['varchar(255)', 'string'],
    ['character varying', 'string'],
    ['enum(\'new\',\'done\')', 'string'],
  ])('reads %s as %s', (declared, family) => {
    expect(columnTypeOfSql(declared)).toBe(family);
  });
});
