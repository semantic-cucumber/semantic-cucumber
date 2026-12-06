import type { PageScripting } from './page-scripting';

export interface PageBlob {
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

interface ReadBlob {
  readonly url: string;
  readonly dataUrl?: string;
}

// The addresses travel inside the source: `PageScripting.run` hands the page an element, never data.
function readBlobsSource(urls: readonly string[]): string {
  return `() => Promise.all(${JSON.stringify(urls)}.map((url) =>
    fetch(url)
      .then((response) => response.blob())
      .then((blob) => new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ url, dataUrl: reader.result });
        reader.onerror = () => resolve({ url });
        reader.readAsDataURL(blob);
      }))
      .catch(() => ({ url }))))`;
}

/** Each address with what the page could still read of it, `undefined` once revoked or when the page is gone. */
export async function readPageBlobs<Element>(scripting: PageScripting<Element>, urls: readonly string[]): Promise<Map<string, PageBlob | undefined>> {
  const read = await scripting.run<readonly ReadBlob[]>(readBlobsSource(urls)).catch((): readonly ReadBlob[] => urls.map((url) => ({ url })));
  return new Map(read.map(({ url, dataUrl }) => [url, dataUrl === undefined ? undefined : blobOfDataUrl(dataUrl)]));
}

function blobOfDataUrl(dataUrl: string): PageBlob | undefined {
  const parsed = /^data:([^;,]*)(?:;[^,]*)?;base64,(.*)$/s.exec(dataUrl);
  if (parsed === null) return undefined;
  return { contentType: parsed[1] || 'application/octet-stream', bytes: new Uint8Array(Buffer.from(parsed[2]!, 'base64')) };
}
