import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';

import {
  registerFlushOnExit,
  startSequenceTelemetry,
  TRACE_FILE_ENV,
  type SequenceSdk,
  type ShutdownProcess,
} from '../src/telemetry';

function fakeSdk(): SequenceSdk & { started: boolean; shutdownCalls: number } {
  return {
    started: false,
    shutdownCalls: 0,
    start() {
      this.started = true;
    },
    async shutdown() {
      this.shutdownCalls += 1;
    },
  };
}

describe('startSequenceTelemetry', () => {
  it('sets nothing up and reports the missing trace file', () => {
    const onMissingTraceFile = vi.fn();
    const createSdk = vi.fn();

    const result = startSequenceTelemetry({
      createSdk,
      onMissingTraceFile,
      env: {},
      registerShutdown: () => {},
    });

    expect(result).toBeUndefined();
    expect(onMissingTraceFile).toHaveBeenCalledOnce();
    expect(createSdk).not.toHaveBeenCalled();
  });

  it('builds the SDK with the path read from the environment', () => {
    const sdk = fakeSdk();
    const createSdk = vi.fn(() => sdk);

    startSequenceTelemetry({
      createSdk,
      env: { [TRACE_FILE_ENV]: '/tmp/trace.ndjson' },
      registerShutdown: () => {},
    });

    expect(createSdk).toHaveBeenCalledWith('/tmp/trace.ndjson');
  });

  it('tells the trace file once the SDK has started, so the report knows the service is instrumented', () => {
    const sdk = fakeSdk();
    const startedSeen: boolean[] = [];

    startSequenceTelemetry({
      createSdk: () => sdk,
      onStarted: (traceFilePath) => startedSeen.push(sdk.started && traceFilePath === '/tmp/trace.ndjson'),
      env: { [TRACE_FILE_ENV]: '/tmp/trace.ndjson' },
      registerShutdown: () => {},
    });

    expect(startedSeen).toEqual([true]);
  });

  it('starts nothing when another SDK holds the process, and hands the trace file to say why', () => {
    const createSdk = vi.fn();
    const onTracingTaken = vi.fn();

    const result = startSequenceTelemetry({
      createSdk,
      isTracingTaken: () => true,
      onTracingTaken,
      env: { [TRACE_FILE_ENV]: '/tmp/trace.ndjson' },
      registerShutdown: () => {},
    });

    expect(result).toBeUndefined();
    expect(createSdk).not.toHaveBeenCalled();
    expect(onTracingTaken).toHaveBeenCalledWith('/tmp/trace.ndjson');
  });

  it('starts the SDK it set up', () => {
    const sdk = fakeSdk();

    startSequenceTelemetry({
      createSdk: () => sdk,
      env: { [TRACE_FILE_ENV]: '/tmp/trace.ndjson' },
      registerShutdown: () => {},
    });

    expect(sdk.started).toBe(true);
  });

  it('wires the graceful shutdown to the SDK flush', async () => {
    const sdk = fakeSdk();
    let registered: (() => Promise<void>) | undefined;

    startSequenceTelemetry({
      createSdk: () => sdk,
      env: { [TRACE_FILE_ENV]: '/tmp/trace.ndjson' },
      registerShutdown: (shutdown) => {
        registered = shutdown;
      },
    });

    await registered?.();
    expect(sdk.shutdownCalls).toBe(1);
  });
});

function fakeProcess(): ShutdownProcess & EventEmitter & { kills: string[] } {
  const emitter = new EventEmitter() as EventEmitter & ShutdownProcess & { kills: string[]; pid: number };
  emitter.pid = 42;
  emitter.kills = [];
  emitter.kill = (pid: number, signal: string) => emitter.kills.push(`${pid}:${signal}`);
  return emitter;
}

describe('flushing the trace when the service stops', () => {
  it('flushes on SIGTERM, then lets the signal stop the service', async () => {
    const target = fakeProcess();
    const shutdown = vi.fn(async () => {});

    registerFlushOnExit(shutdown, target);
    target.emit('SIGTERM');
    await vi.waitFor(() => expect(target.kills).toEqual(['42:SIGTERM']));

    expect(shutdown).toHaveBeenCalledOnce();
  });

  it('leaves the stop to the application when it handles SIGTERM itself', async () => {
    const target = fakeProcess();
    const shutdown = vi.fn(async () => {});
    target.on('SIGTERM', () => {});

    registerFlushOnExit(shutdown, target);
    target.emit('SIGTERM');
    await vi.waitFor(() => expect(shutdown).toHaveBeenCalledOnce());

    expect(target.kills).toEqual([]);
  });

  it('still stops the service when the flush fails', async () => {
    const target = fakeProcess();

    vi.spyOn(console, 'error').mockImplementation(() => {});

    registerFlushOnExit(async () => Promise.reject(new Error('disk full')), target);
    target.emit('SIGTERM');

    await vi.waitFor(() => expect(target.kills).toEqual(['42:SIGTERM']));
  });

  it('flushes on a normal exit without raising any signal', async () => {
    const target = fakeProcess();
    const shutdown = vi.fn(async () => {});

    registerFlushOnExit(shutdown, target);
    target.emit('beforeExit');
    await vi.waitFor(() => expect(shutdown).toHaveBeenCalledOnce());

    expect(target.kills).toEqual([]);
  });
});
