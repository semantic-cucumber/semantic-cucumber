import { readFileSync } from 'node:fs';

import avro from 'avsc';
import { Kafka, type Producer } from 'kafkajs';

export type Reading = { sensor: string; celsius: number };

// The schema id a Schema Registry would have given: fixed, the bench runs without a registry.
export const READING_SCHEMA_ID = 7;

const readingType = avro.Type.forSchema(JSON.parse(readFileSync(new URL('../schemas/reading.avsc', import.meta.url), 'utf8')));

/** The Confluent wire format: a zero magic byte, the schema id on four bytes, then the Avro body. */
export function confluentAvroOf(reading: Reading): Buffer {
  const prefix = Buffer.alloc(5);
  prefix.writeUInt8(0, 0);
  prefix.writeUInt32BE(READING_SCHEMA_ID, 1);
  return Buffer.concat([prefix, readingType.toBuffer(reading)]);
}

export class ReadingPublisher {
  private readonly producer: Producer;
  private readonly topic: string;

  constructor(brokerUrl: string, topic: string) {
    this.producer = new Kafka({ clientId: 'technical-bench', brokers: [new URL(brokerUrl).host] }).producer();
    this.topic = topic;
  }

  connect(): Promise<void> {
    return this.producer.connect();
  }

  async publish(reading: Reading): Promise<void> {
    await this.producer.send({
      topic: this.topic,
      messages: [{ key: reading.sensor, value: confluentAvroOf(reading), headers: { producer: 'technical-bench' } }],
    });
  }
}
