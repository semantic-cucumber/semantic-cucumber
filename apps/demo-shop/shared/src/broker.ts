export type BrokerEngine = 'kafka' | 'rabbitmq';

const ENGINES_BY_SCHEME: Readonly<Record<string, BrokerEngine>> = {
  'kafka:': 'kafka',
  'amqp:': 'rabbitmq',
};

// The exchange every bench service publishes to and binds on, when the stack runs RabbitMQ.
export const EVENTS_EXCHANGE = 'shop';

// The scheme of the URL is the only switch, as for the database: the same service image
// runs on either broker, and the stack chooses by the URL it hands over.
export function brokerEngineOf(brokerUrl: string): BrokerEngine {
  const scheme = /^[a-z]+:/.exec(brokerUrl)?.[0];
  const engine = scheme === undefined ? undefined : ENGINES_BY_SCHEME[scheme];
  if (engine === undefined) {
    const supported = Object.keys(ENGINES_BY_SCHEME).map((known) => `${known}//`).join(', ');
    throw new Error(`Unsupported broker URL "${brokerUrl}": expected one of ${supported}.`);
  }
  return engine;
}

/** `kafka://kafka:9092` → `["kafka:9092"]`, the shape kafkajs takes. */
export function kafkaBrokersOf(brokerUrl: string): string[] {
  return brokerUrl.replace(/^kafka:\/\//, '').replace(/\/.*$/, '').split(',');
}
