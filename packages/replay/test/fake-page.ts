import type { PageScripting } from '../src/page-scripting';

/**
 * A fake automation tool: the agent is "installed" once the install script has run, and a
 * capture then returns a page with a logo and, when targeted, the element's id and box.
 */
export function fakePage(options: { screen?: object; failing?: boolean; highlighting?: boolean; destinationFailing?: boolean; styled?: boolean; blobPhoto?: { readable: boolean } } = {}) {
  let installed = false;
  let destinationMarked = false;
  let marked = 0;
  const calls: { source: string; element?: string }[] = [];
  const located: string[] = [];
  const scripting: PageScripting<string> = {
    ...(options.highlighting
      ? {
          locate: (projection: { subject: string }) => {
            located.push(projection.subject);
            return `all:${projection.subject}`;
          },
          runOnAll: async <Result>(source: string): Promise<Result> => {
            marked += source.includes('Write tests') ? 1 : 2;
            return marked as Result;
          },
        }
      : {}),
    async run<Result>(source: string, element?: string): Promise<Result> {
      calls.push({ source, element });
      if (options.failing) throw new Error('page fermée');
      if (source.includes("setAttribute('data-semantic-replay-destination'")) {
        if (options.destinationFailing) throw new Error('élément détaché');
        destinationMarked = true;
        return undefined as Result;
      }
      if (source.includes('if (window.__semanticReplay) return;')) {
        installed = true;
        return undefined as Result;
      }
      if (source.includes('readAsDataURL')) {
        return [options.blobPhoto?.readable ? { url: 'blob:http://localhost:4300/photo-1', dataUrl: 'data:image/png;base64,iVBORw0K' } : { url: 'blob:http://localhost:4300/photo-1' }] as Result;
      }
      if (!installed) return null as Result;
      const destination = destinationMarked ? { destination: { nodeId: 77, box: { x: 400, y: 20, width: 200, height: 500 } } } : {};
      destinationMarked = false;
      return {
        ...destination,
        url: 'http://localhost:4300/tasks',
        viewport: { width: 1280, height: 720 },
        scroll: { x: 0, y: 0 },
        snapshot: {
          type: 0,
          childNodes: [
            { type: 2, tagName: 'img', attributes: { src: '/logo.svg' }, childNodes: [] },
            ...(options.blobPhoto ? [{ type: 2, tagName: 'img', attributes: { src: 'blob:http://localhost:4300/photo-1' }, childNodes: [] }] : []),
            ...(options.styled ? [{ type: 2, tagName: 'link', attributes: { rel: 'stylesheet', _cssText: 'body { background: url(/bg.png) }' }, childNodes: [] }] : []),
          ],
        },
        ...(element !== undefined ? { target: { nodeId: 42, box: { x: 10, y: 20, width: 100, height: 30 } } } : {}),
        ...(element === 'password-input' ? { concealsValue: true } : {}),
        ...(options.screen !== undefined ? { interactives: [], screen: options.screen } : {}),
        ...(marked > 0 ? { highlights: Array.from({ length: marked }, (_, index) => ({ matched: true, nodeId: 100 + index })) } : {}),
      } as Result;
    },
  };
  return { scripting, calls, located, isInstalled: () => installed };
}
