import { describe, expect, it } from 'vitest';
import { RunStreamReader } from '../../../../../src/report/pages/project/console/run-stream-reader';

const encoder = new TextEncoder();

/** A stream that sends these pieces, then ends unless told to stay open; answers what it told until it dropped. */
async function told(pieces: readonly Uint8Array[], status = 200) {
  const events: string[] = [];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(piece);
      controller.close();
    },
  });
  const reader = new RunStreamReader('/run-stream', async () => new Response(body, { status }));
  reader.onmessage = ({ data }) => events.push(`message ${data}`);
  reader.addEventListener('done', ({ data }) => events.push(`done ${data}`));
  await new Promise<void>((resolve) => (reader.onerror = resolve));
  return { events, readyState: reader.readyState };
}

describe('reading the stream of a run through a request', () => {
  it('tells each message, and each named event, in order', async () => {
    const { events } = await told([encoder.encode('data: {"line":"a"}\n\nevent: done\ndata: {"success":true}\n\n')]);

    expect(events).toEqual(['message {"line":"a"}', 'done {"success":true}']);
  });

  it('puts together a message cut between two pieces, in the middle of a character too', async () => {
    const bytes = encoder.encode('data: {"line":"é"}\n\n');
    const cut = bytes.indexOf(0xc3) + 1;

    expect((await told([bytes.slice(0, cut), bytes.slice(cut)])).events).toEqual(['message {"line":"é"}']);
  });

  it('is closed for the page once the server dropped it', async () => {
    expect((await told([])).readyState).toBe(2);
  });

  it('says a refused stream apart from a dropped one, which would read as a failed run', async () => {
    const said: string[] = [];
    const reader = new RunStreamReader('/run-stream', async () => new Response('no', { status: 401 }));
    reader.onerror = () => said.push('dropped');
    reader.onrefusal = () => said.push('refused');
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(said).toEqual(['refused']);
    expect(reader.readyState).toBe(2);
  });

  it('keeps whole a line that holds the other separators of lines', async () => {
    const line = JSON.stringify({ line: 'before\u2028between\u2029after' });

    expect((await told([encoder.encode(`data: ${line}\n\n`)])).events).toEqual([`message ${line}`]);
  });

  it('says nothing more once the page closed it', async () => {
    let send: (piece: Uint8Array) => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => void (send = (piece) => controller.enqueue(piece)) });
    let request: RequestInit = {};
    const reader = new RunStreamReader('/run-stream', async (_address, init) => ((request = init), new Response(body)));
    const events: string[] = [];
    reader.onmessage = ({ data }) => events.push(data);
    reader.onerror = () => events.push('dropped');

    reader.close();
    send(encoder.encode('data: "late"\n\n'));
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(events).toEqual([]);
    expect(request.signal?.aborted).toBe(true);
  });
});
