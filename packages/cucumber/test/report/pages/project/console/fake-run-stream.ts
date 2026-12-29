/** The answer of a server to a page that follows a run: the test says what the run writes, each piece read before it goes on. */
export class FakeRunStream {
  private readonly waiting: ((piece: { readonly done: boolean; readonly value?: Uint8Array }) => void)[] = [];
  private readonly encoder = new TextEncoder();

  readonly answer = { ok: true, status: 200, body: { getReader: () => ({ read: () => new Promise((resolve) => this.waiting.push(resolve)) }) } };

  write(line: string): Promise<void> {
    return this.send(`data: ${JSON.stringify({ line })}\n\n`);
  }

  emit(name: string, data: unknown): Promise<void> {
    return this.send(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  end(success: boolean, stopped?: 'gentle' | 'forced'): Promise<void> {
    return this.emit('done', { success, ...(stopped === undefined ? {} : { stopped }) });
  }

  private async send(text: string): Promise<void> {
    const read = this.waiting.shift();
    if (read === undefined) throw new Error('The page follows no run');
    read({ done: false, value: this.encoder.encode(text) });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
