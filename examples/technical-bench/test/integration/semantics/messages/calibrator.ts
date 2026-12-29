import { readFileSync } from 'node:fs';

import { Messages, type MessageFactory } from '@semantic-cucumber/cucumber';
import avro from 'avsc';

export type Calibration = { sensor: string; offset: number };

// The schema id a Schema Registry would have given: fixed, the bench runs without a registry.
const CALIBRATION_SCHEMA_ID = 8;

const calibrationType = avro.Type.forSchema(
  JSON.parse(readFileSync(new URL('../../../../schemas/calibration.avsc', import.meta.url), 'utf8')),
);

/** The calibrator's format, the Confluent wire format: a zero magic byte, the schema id on four bytes, the Avro body. */
export const calibratorAvro: MessageFactory = (_messageName, payload) => {
  const prefix = Buffer.alloc(5);
  prefix.writeUInt32BE(CALIBRATION_SCHEMA_ID, 1);
  return new Uint8Array(Buffer.concat([prefix, calibrationType.toBuffer(payload)]));
};

/** The calibrations the calibrator publishes, keyed by their sensor: one sensor's stay in order. */
export const calibrationRequested = Messages.create<Calibration>({
  topic: 'calibrations',
  name: 'CalibrationRequested',
  factory: 'calibrator',
  key: (calibration) => calibration.sensor,
});
