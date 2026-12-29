import { describe, expect, it } from 'vitest';
import { caseSaidOf, effectLabelSaidOf, familySaidOf, statusSaidOf, systemTypeSaidOf } from '../../../../src/report/ui/text/case-labels';



describe('the label of a case', () => {
  it('says a known case from the catalog, an unknown one as written', () => {
    expect(['nominal', 'serverError', 'ignored', 'timeout'].map(caseSaidOf)).toEqual([{ key: 'case.nominal' }, { key: 'case.serverError' }, { key: 'case.ignored' }, 'timeout']);
  });

  it('says the outage of an API a use case of the screen calls', () => {
    expect(caseSaidOf('outage')).toEqual({ key: 'case.outage' });
  });

  it('says a case brought by an event as that case, by an event', () => {
    expect(['event:inputDown', 'event:timeout'].map(caseSaidOf)).toEqual([
      { key: 'action.case.withEvent', params: { case: { key: 'case.inputDown' } } },
      { key: 'action.case.withEvent', params: { case: 'timeout' } },
    ]);
  });
});

describe('the label of a nature', () => {
  it('says a known nature from the catalog, another as written', () => {
    expect(['mail', 'event', 'partner', 'ui', 'push', 'database', 'cache', 'storage', 'queue'].map(familySaidOf)).toEqual([
  { key: 'family.mail' },
  { key: 'family.event' },
  { key: 'family.partner' },
  { key: 'family.ui' },
  { key: 'family.push' },
  { key: 'family.database' },
  { key: 'family.cache' },
  { key: 'family.storage' },
  'queue',
]);
  });
});

describe('the label of an effect', () => {
  it('says the default label of a message bus from the catalog, as an older model wrote it too', () => {
    expect(['Message bus', 'Event'].map(effectLabelSaidOf)).toEqual([{ key: 'family.event' }, { key: 'family.event' }]);
  });

  it('says a default label the analysis writes from the catalog, another as written', () => {
    expect(['Mail', 'Event', 'Real-time push', 'Interface', 'Database', 'Cache', 'Browser storage', 'Order confirmation'].map(effectLabelSaidOf)).toEqual([
      { key: 'family.mail' },
      { key: 'family.event' },
      { key: 'family.push' },
      { key: 'family.ui' },
      { key: 'family.database' },
      { key: 'family.cache' },
      { key: 'family.storage' },
      'Order confirmation',
    ]);
  });
});

describe('the type of a nature', () => {
  it('says a known nature from the catalog, another as written, none as a system', () => {
    expect(['mail', 'event', 'partner', 'database', 'cache', 'storage', 'ui', 'queue', ''].map(systemTypeSaidOf)).toEqual([
      { key: 'systemType.mail' },
      { key: 'systemType.event' },
      { key: 'systemType.partner' },
      { key: 'systemType.base' },
      { key: 'systemType.cache' },
      { key: 'systemType.storage' },
      { key: 'systemType.ui' },
      'queue',
      { key: 'systemType.system' },
    ]);
  });
});

describe('the label of a status', () => {
  it('says a known status from the catalog, another as written', () => {
    expect(['passed', 'failed', 'pending', 'skipped', 'undefined', 'ambiguous', 'unknown', 'flaky'].map(statusSaidOf)).toEqual([
      { key: 'status.passed' },
      { key: 'status.failed' },
      { key: 'status.pending' },
      { key: 'status.skipped' },
      { key: 'status.undefined' },
      { key: 'status.ambiguous' },
      { key: 'status.unknown' },
      'flaky',
    ]);
  });
});
