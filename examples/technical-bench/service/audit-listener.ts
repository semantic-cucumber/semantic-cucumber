import { Kafka, type Consumer, type Producer } from 'kafkajs';

/** Audits the sensors asked for on its own broker, and says so there: the record is wrapped as its auditor writes it. */
export class AuditListener {
  private readonly consumer: Consumer;
  private readonly producer: Producer;

  constructor(brokerUrl: string) {
    const kafka = new Kafka({ clientId: 'technical-bench-audits', brokers: [new URL(brokerUrl).host] });
    this.consumer = kafka.consumer({ groupId: 'technical-bench-audits' });
    this.producer = kafka.producer();
  }

  async start(): Promise<void> {
    await Promise.all([this.consumer.connect(), this.producer.connect()]);
    await this.consumer.subscribe({ topic: 'audits', fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (message.value === null) return;
        const { record } = JSON.parse(message.value.toString()) as { record: { sensor: string } };
        await this.producer.send({ topic: 'audited', messages: [{ value: JSON.stringify({ sensor: record.sensor }) }] });
      },
    });
  }
}
