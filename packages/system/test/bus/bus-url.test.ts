import { describe, expect, it } from 'vitest';
import { kafkaBrokersOf } from '../../src/bus/bus-url';

describe('kafkaBrokersOf', () => {
  it('gives the brokers of the URL, a list included', () => {
    expect(kafkaBrokersOf('kafka://localhost:9092')).toBe('localhost:9092');
    expect(kafkaBrokersOf('kafka://a:9092,b:9092/')).toBe('a:9092,b:9092');
  });

  it('refuses a URL that names no broker', () => {
    expect(() => kafkaBrokersOf('kafka://')).toThrow(/names its brokers/);
  });
});
