import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { htmlDocumentOf } from '../../../../src/report/ui/components/html-document';

const DOT = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/%3E';

let browser: Browser;
let server: http.Server;
let origin: string;
const hits: string[] = [];

beforeAll(async () => {
  browser = await chromium.launch();
  server = http.createServer((request, response) => {
    if (request.url === '/report') {
      response.writeHead(200, { 'content-type': 'text/html' }).end(htmlDocumentOf({ locale: 'en', title: 'Report', style: 'body { margin: 0 }' }, `<body><img id="own" src='${DOT}'></body>`));
      return;
    }
    hits.push(request.url ?? '');
    response.writeHead(200, { 'content-type': 'image/png' }).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await browser.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('a page of the report', () => {
  // A replayed page keeps the address of a resource the run could not keep: opened, it would tell that server who reads.
  it('loads no image, stylesheet or font from a server, even inside a replayed page it rebuilds', async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/report`);
    await page.evaluate((server) => {
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-same-origin');
      document.body.append(frame);
      frame.contentDocument!.write(
        `<html><head><link rel="stylesheet" href="${server}/sheet.css"><style>@font-face { font-family: Probe; src: url(${server}/font.woff2) } body { font-family: Probe; background: url(${server}/background.png) }</style></head><body>Probe<img src="${server}/avatar.png"></body></html>`,
      );
      frame.contentDocument!.close();
    }, origin);
    await page.waitForTimeout(500);
    await page.close();

    expect(hits).toEqual([]);
  });

  it('still shows the images it carries itself', async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/report`);
    const width = await page.$eval('#own', (image) => (image as HTMLImageElement).naturalWidth);
    await page.close();

    expect(width).toBe(4);
  });
});
