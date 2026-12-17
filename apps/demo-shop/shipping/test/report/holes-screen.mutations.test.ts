import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { otherReactionShown } from '../../../../../tools/report-mutations/expectations';
import { holeEffectsShown, holeProducersShown, showsEffect } from '../../../../../tools/report-mutations/holes-screen';
import { unverifiedEffectsInCheck } from '../../../../../tools/report-mutations/printed-outputs';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

const shipping = reportMutations('apps/demo-shop/shipping', { stack: 'mysql,kafka' });

const CREATE_LABEL = 'carrier:labels:createLabel';
const SHIPMENTS = 'db:shipments.shipments';
const AWAITING_LABEL = 'db:shipments.awaitingLabel';

const labelUnchecked = shipping.mutate('The warehouse hands a parcel over').without('the carrier is asked for a label for the order "o-1"').alone();
const handOverUnchecked = shipping
  .mutate('The warehouse hands a parcel over')
  .without('the shipment "s-1" goes from "TO_PREPARE" to "HANDED_OVER" with the tracking number "TRK-1"')
  .alone();
const cancellationUnchecked = shipping.mutate('An order cancelled before the hand-over is not shipped').without('the shipment "s-1" goes from "TO_PREPARE" to "CANCELLED"').alone();

beforeAll(() => shipping.play(), 30 * 60_000);
afterAll(() => shipping.cleanUp());

describe('a call a refused scenario made', () => {
  it('produces the hole of its use case beside the scenario that left it unchecked, and the scenario that made no call is not marked', () => {
    const model = labelUnchecked.firstAloneRun.model;

    expect(holeEffectsShown(model, 'Hand a parcel over to the carrier')).toHaveLength(1);
    expect(showsEffect(holeEffectsShown(model, 'Hand a parcel over to the carrier'), CREATE_LABEL)).toBe(true);
    expect(holeProducersShown(model, 'Hand a parcel over to the carrier').sort()).toEqual(['The carrier does not deliver to the city of the shipment', labelUnchecked.name].sort());
  });
});

describe('a table and a slice of it, declared with where', () => {
  it('shows no hole on the slice when the change of the whole table is checked', () => {
    expect(showsEffect(holeEffectsShown(shipping.report, 'Hand a parcel over to the carrier'), AWAITING_LABEL)).toBe(false);
  });

  it('shows one hole, on the table, when neither is checked', () => {
    const effects = holeEffectsShown(handOverUnchecked.firstAloneRun.model, 'Hand a parcel over to the carrier');

    expect(effects).toHaveLength(1);
    expect(showsEffect(effects, SHIPMENTS)).toBe(true);
  });
});

describe('a use case an event plays', () => {
  it('shows its unchecked effects as other reactions, never as a hole, and check does not name its scenario', () => {
    const model = cancellationUnchecked.firstAloneRun.model;

    expect(otherReactionShown({ model, scenario: cancellationUnchecked.name }, SHIPMENTS)).toBeUndefined();
    expect(holeEffectsShown(model, 'Stop the shipment of a cancelled order')).toEqual([]);
    expect(unverifiedEffectsInCheck(cancellationUnchecked.firstAloneRun.printed.check).named.has(cancellationUnchecked.name)).toBe(false);
  });
});
