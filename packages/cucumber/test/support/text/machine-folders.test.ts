import { describe, expect, it } from 'vitest';
import { withoutMachineFolders } from '../../../src/support/text/machine-folders';

const onLaptop = withoutMachineFolders({ project: '/home/alice/work/my shop', home: '/home/alice' });
const onWindows = withoutMachineFolders({ project: 'C:\\Users\\alice\\shop', home: 'C:\\Users\\alice' });

describe('a text a run publishes', () => {
  it.each([
    ['a file of the project', 'at pay (/home/alice/work/my shop/src/pay.ts:3:4)', 'at pay (src/pay.ts:3:4)'],
    ['the project itself, at the end of a sentence', 'nothing found in /home/alice/work/my shop.', 'nothing found in ./.'],
    ['another file of the user', 'cannot read /home/alice/.config/shop', 'cannot read ~/.config/shop'],
    ['the user alone', 'HOME=/home/alice', 'HOME=~'],
    ['the address of a file', 'file:///home/alice/work/my%20shop/src/pay.ts', 'file:///src/pay.ts'],
    ['the address a development server gives a file', 'http://localhost:4200/@fs/home/alice/work/my%20shop/a.png', 'http://localhost:4200/@fs/a.png'],
    ['the address it gives a file outside of the project', 'http://localhost:4200/@fs/home/alice/lib/a.png', 'http://localhost:4200/@fs/~/lib/a.png'],
    ['a parameter of an address', '/open?file=%2Fhome%2Falice%2Fwork%2Fmy%20shop%2Fsrc%2Fpay.ts', '/open?file=src%2Fpay.ts'],
    ['a JSON text', '{"at":"/home/alice/work/my shop/src/pay.ts"}', '{"at":"src/pay.ts"}'],
    ['the project named as a folder', 'open "/home/alice/work/my shop/"', 'open "./"'],
    ['a line of a JSON text', '{"said":"first\\n/home/alice/work/my shop/src/pay.ts"}', '{"said":"first\\nsrc/pay.ts"}'],
    ['a line a terminal colours', '\u001b[31m/home/alice/work/my shop/src/pay.ts', '\u001b[31msrc/pay.ts'],
    ['the address an editor opens', 'vscode://file/home/alice/work/my%20shop/src/pay.ts:3', 'vscode://file/src/pay.ts:3'],
    ['the address of a file on a named host', 'file://localhost/home/alice/work/my%20shop/src/pay.ts', 'file://localhost/src/pay.ts'],
    ['a source a bundler names', 'webpack://shop//home/alice/lib/a.ts', 'webpack://shop//~/lib/a.ts'],
    ['an option glued to its value', '-I/home/alice/include', '-I~/include'],
    ['a text cut before it', '…/home/alice/lib/a.ts', '…~/lib/a.ts'],
    ['a message an address encodes', '/fail?said=at%20%2Fhome%2Falice%2Flib%2Fa.ts', '/fail?said=at%20~%2Flib%2Fa.ts'],
    ['a folder a container mounts', "error while creating mount source path '/host_mnt/home/alice/lib'", "error while creating mount source path '/host_mnt/~/lib'"],
    ['a line of a diff', '-/home/alice/work/my shop/src/pay.ts', '-src/pay.ts'],
  ])('names no folder of the machine for %s', (_what, written, published) => {
    expect(onLaptop(written)).toBe(published);
  });

  it.each([
    ['a file of the project', 'at C:\\Users\\alice\\shop\\src\\pay.ts', 'at src\\pay.ts'],
    ['a JSON text', '{"at":"C:\\\\Users\\\\alice\\\\shop\\\\src\\\\pay.ts"}', '{"at":"src\\\\pay.ts"}'],
    ['the address of a file', 'file:///C:/Users/alice/shop/src/pay.ts', 'file:///src/pay.ts'],
    ['another file of the user', 'at C:\\Users\\alice\\other\\a.ts', 'at ~\\other\\a.ts'],
    ['a path read from an address', '/C:/Users/alice/shop/src/pay.ts', '/src/pay.ts'],
    ['a path of any length', '\\\\?\\C:\\Users\\alice\\shop\\src\\pay.ts', '\\\\?\\src\\pay.ts'],
    ['a drive written in lower case', 'file:///c:/Users/alice/shop/src/pay.ts', 'file:///src/pay.ts'],
    ['a parameter of an address', '/open?file=C%3A%5CUsers%5Calice%5Cshop%5Csrc%5Cpay.ts', '/open?file=src%5Cpay.ts'],
  ])('names none on Windows either, for %s', (_what, written, published) => {
    expect(onWindows(written)).toBe(published);
  });

  it.each([['/home/alice-b/work'], ['/home/alice.bak/work'], ['/orders/home'], ['GET /api/home/alice/orders'], ['http://localhost:4200/home/alice'], ['http://localhost:4200/api/home/alice/orders'], ['GET /home/alice/orders']])('is kept as written when the folder is only a part of what it names, %s', (written) => {
    expect(onLaptop(written)).toBe(written);
  });

  it('is written from the project for a neighbour of its repository, wherever the repository lies', () => {
    const inARepository = withoutMachineFolders({ project: '/builds/team/shop/packages/api', repository: '/builds/team/shop', home: '/root' });

    expect(inARepository('read /builds/team/shop/packages/lib/prices.json from /builds/team/shop/packages/api/src/pay.ts')).toBe('read ../../packages/lib/prices.json from src/pay.ts');
    expect(inARepository('file:///builds/team/shop/packages/lib/prices.ts')).toBe('file:///packages/lib/prices.ts');
  });

  it.each([['composed', 'NFC'], ['decomposed', 'NFD']] as const)('names no folder whose accents are %s', (_how, form) => {
    const ofZoe = withoutMachineFolders({ project: '/home/zo\u00e9/shop', home: '/home/zo\u00e9' });

    expect(ofZoe('/home/zo\u00e9/shop/a.ts'.normalize(form))).toBe('a.ts');
  });

  it('names no folder whose name an address encodes in part', () => {
    expect(withoutMachineFolders({ project: '/home/alice/c#/shop', home: '/home/alice' })('file:///home/alice/c%23/shop/a.ts')).toBe('file:///a.ts');
  });

  // In a container the project often lies in `/app`: the route `/app/orders` is no file of it.
  it('is kept as written when the folder has a single name, which a route may start with', () => {
    expect(withoutMachineFolders({ project: '/app', home: '/root' })('GET /app/orders then /root/x')).toBe('GET /app/orders then /root/x');
  });
});

describe('a value a run publishes', () => {
  it('is read to its last text, and is the very same when it names no folder', () => {
    const untouched = { rows: [{ total: 12, at: new Date(0) }], label: 'paid' };

    const published = onLaptop({ sample: [{ file: '/home/alice/work/my shop/a.pdf' }], untouched });

    expect(published).toEqual({ sample: [{ file: 'a.pdf' }], untouched });
    expect(published.untouched).toBe(untouched);
  });

  // In a container of development the project lies in `/workspaces/orders`: its routes may start alike.
  it('keeps the path of a call as it is, which joins what the scenario sent to the span and the route', () => {
    const inAContainer = withoutMachineFolders({ project: '/workspaces/orders', home: '/home/user' });
    const call = { method: 'GET', path: '/workspaces/orders/42' };
    const span = { attributes: { 'url.path': '/workspaces/orders/42', 'http.route': '/workspaces/orders/:id', 'http.target': '/workspaces/orders/42?total=12' } };

    expect(inAContainer({ calls: [call], span })).toEqual({ calls: [call], span });
    expect(inAContainer({ path: '/workspaces/orders/42' })).toEqual({ path: '42' });
  });
});
