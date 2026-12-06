import { readFileSync } from 'node:fs';

import avro from 'avsc';
import { Kafka, type Consumer, type Producer } from 'kafkajs';

type Calibration = { sensor: string; offset: number };

const calibrationType = avro.Type.forSchema(JSON.parse(readFileSync(new URL('../schemas/calibration.avsc', import.meta.url), 'utf8')));

/** Reads the Confluent wire format: a zero magic byte, the schema id on four bytes, then the Avro body. */
function calibrationOf(value: Buffer): Calibration {
  if (value.readUInt8(0) !== 0) throw new Error(`no Confluent magic byte: ${value.subarray(0, 5).toString('hex')}`);
  return calibrationType.fromBuffer(value.subarray(5)) as Calibration;
}

/**
 * Applies the calibrations it consumes, in Avro, and publishes in JSON what it applied so far to each sensor, with the
 * partitions they came from and their key: what tells a key the producer gave from a message sent without one.
 */
export class CalibrationListener {
  private readonly consumer: Consumer;
  private readonly producer: Producer;
  private readonly consumed: string;
  private readonly published: string;
  private readonly applied = new Map<string, { offsets: number[]; partitions: number[] }>();

  // No parameter properties: the service runs its TypeScript by type stripping, which does not rewrite them.
  constructor(brokerUrl: string, consumed: string, published: string) {
    this.consumed = consumed;
    this.published = published;
    const kafka = new Kafka({ clientId: 'technical-bench-calibrations', brokers: [new URL(brokerUrl).host] });
    this.consumer = kafka.consumer({ groupId: 'technical-bench-calibrations' });
    this.producer = kafka.producer();
  }

  async start(): Promise<void> {
    await Promise.all([this.consumer.connect(), this.producer.connect()]);
    await this.consumer.subscribe({ topic: this.consumed, fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ partition, message }) => {
        if (message.value === null) return;
        const { sensor, offset } = calibrationOf(message.value);
        const sensorApplied = this.applied.get(sensor) ?? { offsets: [], partitions: [] };
        sensorApplied.offsets.push(offset);
        sensorApplied.partitions.push(partition);
        this.applied.set(sensor, sensorApplied);
        await this.producer.send({
          topic: this.published,
          messages: [{ value: JSON.stringify({ sensor, applied: sensorApplied.offsets, partitions: sensorApplied.partitions, key: message.key?.toString() ?? null }) }],
        });
      },
    });
  }
}
