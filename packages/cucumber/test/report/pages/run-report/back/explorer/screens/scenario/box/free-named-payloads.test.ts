import { describe, expect, it } from 'vitest';
import { payloadsOfOutput } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';

const welcome = { system: 'mail:outbox', family: 'mail', label: 'Send a welcome', op: 'welcome' };
const receipt = { system: 'mail:outbox', family: 'mail', label: 'Send a receipt', op: 'receipt' };
const outbox = { system: 'mail:outbox', family: 'mail', label: 'mail:outbox' };
const digest = { system: 'digest.sent', systemKey: 'mail:outbox', partsRead: ['mail:outbox:receipt'], samples: [] };

describe('the payloads of a slice named by the project', () => {
  it('come back to the operation the slice reads', () => {
    expect(payloadsOfOutput([digest], receipt, [])).toEqual([digest]);
  });

  it('leave another operation of the same system alone', () => {
    expect(payloadsOfOutput([digest], welcome, [])).toEqual([]);
  });

  it('come back to the output of the system they are kept under', () => {
    expect(payloadsOfOutput([digest], outbox, [])).toEqual([digest]);
  });

  it('leave another system alone', () => {
    expect(payloadsOfOutput([{ ...digest, systemKey: 'push:phone', partsRead: [] }], outbox, [])).toEqual([]);
  });
});
