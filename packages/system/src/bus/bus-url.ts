/**
 * The brokers of a `kafka://` URL, as the Kafka client takes them: `kafka://a:9092,b:9092` gives
 * `a:9092,b:9092`. Read by hand: a WHATWG URL refuses a list of hosts.
 */
export function kafkaBrokersOf(url: string): string {
  const brokers = url.replace(/^kafka:\/\//i, '').replace(/\/.*$/, '');
  if (brokers === '') throw new Error('A kafka:// URL names its brokers: kafka://localhost:9092.');
  return brokers;
}
