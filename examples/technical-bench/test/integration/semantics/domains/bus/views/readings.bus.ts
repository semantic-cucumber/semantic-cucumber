import { readFileSync } from 'node:fs';

import { derived, entriesOf, Systems, together, topic, type TopicMessage } from '@semantic-cucumber/system';
import avro from 'avsc';

export type Reading = { sensor: string; celsius: number };

export type PublishedReading = Reading & {
  readonly schemaId: number;
  readonly key: string | null;
  readonly headers: Readonly<Record<string, string>>;
};

const readingType = avro.Type.forSchema(
  JSON.parse(readFileSync(new URL('../../../../../../schemas/reading.avsc', import.meta.url), 'utf8')),
);

/** The Confluent wire format: a zero magic byte, the schema id on four bytes, then the Avro body. */
function confluentAvro(message: TopicMessage): PublishedReading {
  const bytes = Buffer.from(message.value);
  if (bytes.readUInt8(0) !== 0) throw new Error(`${message.topic}: no Confluent magic byte, the message starts with ${bytes.subarray(0, 5).toString('hex')}`);
  const reading = readingType.fromBuffer(bytes.subarray(5)) as Reading;
  return { ...reading, schemaId: bytes.readUInt32BE(1), key: message.keyText(), headers: message.headers };
}

/** What the service applied to a sensor so far, the partitions the calibrations came from, and their key. */
export type AppliedCalibrations = {
  readonly sensor: string;
  readonly applied: readonly number[];
  readonly partitions: readonly number[];
  readonly key: string | null;
};

/** The readings the service publishes in Avro on the `readings` topic, and the calibrations it applied, in JSON. */
class ReadingEvents extends Systems.MessageBus.with({
  name: 'bus:readings',
  topics: { readings: topic('readings', confluentAvro), calibrated: topic<AppliedCalibrations>('calibrated') },
}) {
  readonly sensorsCarried = derived(together('bus:sensors', this.topics.readings, this.topics.calibrated), 'carried', (carried) =>
    (entriesOf(carried) as { readonly sensor: string }[]).map(({ sensor }) => ({ sensor })),
  );
}

export const readingEvents = ReadingEvents.create();
