import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Drivers } from '../../src/drivers/drivers';
import { forgetCaches } from '../../src/http/caches';

// A running WireMock (`docker run -p 18089:8080 wiremock/wiremock`), named by WIREMOCK_URL.
// Named `.wiremock.` to run one file after another: each empties the journal the others read.
const wiremock = process.env['WIREMOCK_URL'];

describe.skipIf(wiremock === undefined)('a file served by a real WireMock', () => {
  afterAll(() => forgetCaches());

  it('reaches the client byte for byte under its type, and the journal keeps the file, not its bytes', async () => {
    await forgetCaches();
    const driver = Drivers.wiremock(wiremock!);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x10]);
    await driver.stub({
      name: 'served-file-thumbnail',
      match: { method: 'GET', path: '/served-file/thumbnails/:id' },
      response: { status: 200, file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes } },
    });

    const answer = await fetch(`${wiremock}/served-file/thumbnails/7`);

    expect(answer.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(bytes);
    const [call] = await driver.recorded('served-file-thumbnail');
    expect(call?.responseFile).toEqual({ name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 5 });
    expect(call?.responseBodyText).toBeUndefined();
  });

  it('reaches the client byte for byte from a subfolder of the baseline', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'baseline-'));
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00]);
    fs.mkdirSync(path.join(root, 'files', 'served-file'), { recursive: true });
    fs.mkdirSync(path.join(root, 'mappings'));
    fs.writeFileSync(path.join(root, 'files', 'served-file', 'logo.png'), bytes);
    fs.writeFileSync(path.join(root, 'mappings', 'logo.json'), JSON.stringify({ request: { method: 'GET', url: '/served-file/logo' }, response: { status: 200, bodyFileName: 'served-file/logo.png' } }));

    await Drivers.wiremock(wiremock!, { baseline: { mappings: path.join(root, 'mappings'), files: path.join(root, 'files') } }).loadBaseline();
    const answer = await fetch(`${wiremock}/served-file/logo`);

    expect(answer.status).toBe(200);
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(bytes);
  });
});
