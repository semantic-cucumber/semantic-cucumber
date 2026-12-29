import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RunChannel, writtenSince } from '../../../../src/entry-points/server/runs/run-channel';

/** A run the test ends, and the stops it was asked for. */
function controlledRun() {
  const stops: boolean[] = [];
  let end: (success: boolean) => void = () => undefined;
  const channel = new RunChannel({
    run: () => new Promise<boolean>((resolve) => (end = resolve)),
    stop: (force) => stops.push(force),
  });
  return { channel, stops, end: (success: boolean) => end(success) };
}

/** A page following the run: the events it received, by name. */
function reader(channel: RunChannel) {
  const events: { event: string | null; data: unknown }[] = [];
  const response = {
    writeHead: () => response,
    write: (chunk: string) => {
      const event = /^event: (.+)$/m.exec(chunk)?.[1] ?? null;
      events.push({ event, data: JSON.parse(/^data: (.+)$/m.exec(chunk)![1]!) });
      return true;
    },
  } as unknown as ServerResponse;
  channel.follow({ on: () => undefined } as unknown as IncomingMessage, response);
  return events;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('stopping a run from its page', () => {
  it('interrupts it gently the first time, and ends it stopped rather than failed', async () => {
    const { channel, stops, end } = controlledRun();
    channel.start();
    await settle();
    const events = reader(channel);

    expect(channel.stop()).toBe('stopping');
    end(false);
    await settle();

    expect(stops).toEqual([false]);
    expect(events.filter((event) => event.event !== null)).toEqual([
      { event: 'stopping', data: { forced: false } },
      { event: 'done', data: { success: false, stopped: 'gentle' } },
    ]);
  });

  it('forces the stop when asked again while the run tears down', async () => {
    const { channel, stops, end } = controlledRun();
    channel.start();
    await settle();

    channel.stop();
    expect(channel.stop()).toBe('forced');
    const events = reader(channel);
    end(false);
    await settle();

    expect(stops).toEqual([false, true]);
    expect(events.find((event) => event.event === 'done')?.data).toEqual({ success: false, stopped: 'forced' });
  });

  it('tells a page that joins during the teardown that the run is stopping', async () => {
    const { channel } = controlledRun();
    channel.start();
    await settle();
    channel.stop();

    expect(reader(channel)).toContainEqual({ event: 'stopping', data: { forced: false } });
  });

  it('tells a page that joins after a stopped run ended only how it ended, no longer that it is stopping', async () => {
    const { channel, end } = controlledRun();
    channel.start();
    await settle();
    channel.stop();
    end(false);
    await settle();

    expect(reader(channel).filter((event) => event.event !== null)).toEqual([{ event: 'done', data: { success: false, stopped: 'gentle' } }]);
  });

  it('has nothing to stop when no run goes on', () => {
    expect(controlledRun().channel.stop()).toBe('idle');
  });

  it('starts the next run afresh, not stopped', async () => {
    const { channel, end } = controlledRun();
    channel.start();
    await settle();
    channel.stop();
    end(false);
    await settle();

    channel.start();
    await settle();
    const events = reader(channel);
    end(true);
    await settle();

    expect(events.find((event) => event.event === 'done')?.data).toEqual({ success: true });
  });
});

describe('a run that ends having written its report', () => {
  it('says so at its end, failed or not: undefined steps fail the run, its report is still there to read', async () => {
    const channel = new RunChannel({ run: async () => false }, () => true);
    const events = reader(channel);

    channel.start();
    await settle();

    expect(events.find((event) => event.event === 'done')?.data).toEqual({ success: false, reported: true });
  });

  it('says nothing of a report when the run wrote none, its environment never up say', async () => {
    const channel = new RunChannel({ run: async () => false }, () => false);
    const events = reader(channel);

    channel.start();
    await settle();

    expect(events.find((event) => event.event === 'done')?.data).toEqual({ success: false });
  });

  it("knows the report written by this run from the previous run's", () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'run-report-'));
    const file = path.join(folder, 'semantic-exec.json');
    const startedAt = Date.now();

    expect(writtenSince(file)(startedAt)).toBe(false);
    fs.writeFileSync(file, '{}');
    fs.utimesSync(file, new Date(startedAt - 60_000), new Date(startedAt - 60_000));
    expect(writtenSince(file)(startedAt)).toBe(false);
    fs.utimesSync(file, new Date(startedAt + 1_000), new Date(startedAt + 1_000));
    expect(writtenSince(file)(startedAt)).toBe(true);

    fs.rmSync(folder, { recursive: true, force: true });
  });
});

/** A run that writes the next of its lines when it starts, then waits for the test to end it. */
function writingRun(lines: string[]) {
  let end: (success: boolean) => void = () => undefined;
  const channel = new RunChannel({
    run: (onLine) => {
      onLine(lines.shift()!);
      return new Promise<boolean>((resolve) => (end = resolve));
    },
  });
  return { channel, end: (success: boolean) => end(success) };
}

const linesOf = (events: { event: string | null; data: unknown }[]): string[] =>
  events.map((event) => (event.data as { line?: string }).line).filter((line) => line !== undefined);

describe('the output a page reads, from one run to the next', () => {
  it('replays to a page joining the second run only what the second run wrote', async () => {
    const { channel, end } = writingRun(['A', 'B']);
    channel.start();
    await settle();
    end(true);
    await settle();
    channel.start();
    await settle();

    expect(linesOf(reader(channel))).toEqual(['B']);
  });

  it('tells a page that followed the first run to clear it when the second one starts', async () => {
    const { channel, end } = writingRun(['A', 'B']);
    channel.start();
    await settle();
    const events = reader(channel);
    end(true);
    await settle();

    channel.start();
    await settle();

    expect(events.slice(events.findIndex((event) => event.event === 'done') + 1)).toEqual([
      { event: null, data: { reset: true } },
      { event: null, data: { line: 'B' } },
    ]);
  });

  it('writes why a run could not be launched, and ends it failed', async () => {
    const channel = new RunChannel({ run: () => Promise.reject(new Error('no cli')) });
    const events = reader(channel);

    channel.start();
    await settle();

    expect(linesOf(events).join('')).toContain('no cli');
    expect(events.find((event) => event.event === 'done')?.data).toEqual({ success: false });
  });

  it('writes nothing more to a page once it has closed', async () => {
    const { channel, end } = writingRun(['A']);
    const handlers: Record<string, () => void> = {};
    const written: string[] = [];
    const response = { writeHead: () => response, write: (chunk: string) => written.push(chunk) } as unknown as ServerResponse;
    channel.follow({ on: (event: string, handler: () => void) => (handlers[event] = handler) } as unknown as IncomingMessage, response);
    channel.start();
    await settle();
    expect(written).toHaveLength(2);

    handlers['close']!();
    end(true);
    await settle();

    expect(written).toHaveLength(2);
  });
});
