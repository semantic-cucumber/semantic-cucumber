import { describe, expect, it } from 'vitest';
import { normalized } from './normalized';

describe('a capture of what the screens receive', () => {
  it('is written alike whatever the order a screen built its keys in', () => {
    expect(JSON.stringify(normalized({ status: 'passed', cases: [{ kind: 'nominal', covered: true }] }))).toBe('{"cases":[{"covered":true,"kind":"nominal"}],"status":"passed"}');
  });

  it('leaves out what only a run decides: its duration, its dates, its trace, the replay it recorded', () => {
    expect(normalized({ status: 'passed', durationMs: 276.4, endedAt: 1794770808012, run: { traceId: 'a1b2', scenarios: 3, replay: { frames: [{ box: { x: 232.62 } }] } } })).toEqual({ status: 'passed', run: { scenarios: 3 } });
  });

  it('keeps the body a use case sent, the date and the identifiers the run drew masked', () => {
    const sample = '{"bodyText":"{\\"sku\\":\\"mug-blue\\",\\"quantity\\":1}","headers":{"date":"Sun, 15 Nov 2026 19:26:47 GMT","x-request-id":"3f2a9c1e-7b4d-4e2a-9f1c-0a1b2c3d4e5f"},"at":"2026-11-15T19:26:47.120Z"}';

    expect(normalized({ samples: [sample] })).toEqual({
      samples: ['{"bodyText":"{\\"sku\\":\\"mug-blue\\",\\"quantity\\":1}","headers":{"date":"<date>","x-request-id":"<uuid>"},"at":"<time>"}'],
    });
  });

  it('masks the trace context a call carries, which a service may send back in its body', () => {
    const echo = '{"headers":{"traceparent":"00-2c6fa4ae5786231e5f0827f0e440c4ee-4a03da6128a6e8ef-01","x-client-name":"Ada"}}';

    expect(normalized(echo)).toBe('{"headers":{"traceparent":"<traceparent>","x-client-name":"Ada"}}');
  });

  it('masks what a database draws for a row: its object id, the time it wrote it, the salted hash of a password', () => {
    const row = '{"_id":"6afcf1310633b83bcb772e6e","sku":"mug-blue","price":1490,"changedAt":1794961713160,"password_hash":"scrypt$mMqrLzbE_Oji6dDgPlYIwg$Jq2T-yFfjEwZig3L"}';

    expect(normalized(row)).toBe('{"_id":"<object id>","sku":"mug-blue","price":1490,"changedAt":<epoch>,"password_hash":"<password hash>"}');
  });

  it('masks the browser that played the run, its version and the brands it gives in an order of its own', () => {
    const headers = '{"user-agent":"Mozilla/5.0 HeadlessChrome/153.0.8010.12 Safari/537.36","sec-ch-ua":"\\"HeadlessChrome\\";v=\\"153\\", \\"Not_A Brand\\";v=\\"8\\""}';
    const masked = '{"user-agent":"Mozilla/5.0 HeadlessChrome/<browser version> Safari/537.36","sec-ch-ua":"<browser brands>"}';

    expect(normalized(headers)).toBe(masked);
    expect(normalized(JSON.stringify({ sample: headers }))).toBe(JSON.stringify({ sample: masked }));
  });

  it('writes what JSON cannot hold as what a screen draws from it: a set as its list, an absent value nowhere', () => {
    expect(normalized({ expanded: new Set(['cart']), byRoute: new Map([['/cart', 2]]), chosen: undefined, rows: [undefined, 1] })).toEqual({ expanded: ['cart'], byRoute: { '/cart': 2 }, rows: [null, 1] });
  });
});
