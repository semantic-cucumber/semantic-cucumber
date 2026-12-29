import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startDetachedServer } from '../../../src/entry-points/server/server-control';
import { ServiceUnavailable } from '../../../src/support/failures/service-unavailable';

describe('startDetachedServer', () => {
  let folder: string;
  beforeEach(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), 'server-control-')); });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  // A run already played keeps its code only over an unavailable service.
  it('says the server is unavailable when its log cannot be written', async () => {
    const taken = path.join(folder, 'taken');
    fs.writeFileSync(taken, '');

    await expect(startDetachedServer(0, path.join(taken, 'server.log'), { locate: async () => undefined })).rejects.toBeInstanceOf(ServiceUnavailable);
  });

  it('says so at once when the server it started ends without answering', async () => {
    const dying = path.join(folder, 'dying.js');
    fs.writeFileSync(dying, 'process.exit(1);');

    await expect(startDetachedServer(0, path.join(folder, 'server.log'), { locate: async () => undefined }, dying)).rejects.toBeInstanceOf(ServiceUnavailable);
  }, 5_000);
});
