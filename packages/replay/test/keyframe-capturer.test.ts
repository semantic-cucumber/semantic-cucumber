import { describe, expect, it } from 'vitest';
import { KeyframeCapturer } from '../src/keyframe-capturer';
import { captureSourceOf } from '../src/page-agent';
import { fakePage } from './fake-page';

const bundle = () => '/* rrweb */';

describe('KeyframeCapturer', () => {
  it('installs the agent on the first capture of a document, then captures', async () => {
    const page = fakePage();
    const keyframe = await new KeyframeCapturer(page.scripting, bundle).outcome();

    expect(page.isInstalled()).toBe(true);
    expect(keyframe).toMatchObject({ moment: 'outcome', url: 'http://localhost:4300/tasks' });
  });

  it('keeps on the keyframe what the screen told beside its inventory', async () => {
    const keyframe = await new KeyframeCapturer(fakePage({ screen: { scopeRoots: ['main'], cut: true } }).scripting, bundle).outcome();

    expect(keyframe?.screen).toEqual({ scopeRoots: ['main'], cut: true });
  });

  it('does not install the agent a second time while the document carries it', async () => {
    const page = fakePage();
    const capturer = new KeyframeCapturer(page.scripting, bundle);
    await capturer.outcome();
    const before = page.calls.length;

    await capturer.outcome();

    expect(page.calls.length - before).toBe(1);
  });

  it('attaches to the gesture its verb, its value and the target found in the same keyframe', async () => {
    const page = fakePage();
    const keyframe = await new KeyframeCapturer(page.scripting, bundle).beforeGesture({ verb: 'fill', element: 'title-input', value: 'Rédiger' });

    expect(keyframe?.moment).toBe('gesture');
    expect(keyframe?.gesture).toEqual({
      verb: 'fill',
      value: 'Rédiger',
      target: { nodeId: 42, box: { x: 10, y: 20, width: 100, height: 30 } },
    });
    expect(page.calls.at(-1)?.element).toBe('title-input');
  });

  it('writes dots of a fixed length for what is typed in a password field', async () => {
    const keyframe = await new KeyframeCapturer(fakePage().scripting, bundle).beforeGesture({ verb: 'fill', element: 'password-input', value: 'correct horse' });

    expect(keyframe?.gesture?.value).toBe('••••••••');
  });

  it('keeps how the test designated the target and the drop zone, so the replay can name them', async () => {
    const keyframe = await new KeyframeCapturer(fakePage().scripting, bundle).beforeGesture({
      verb: 'dragTo',
      element: 'card',
      destination: 'column',
      targetLocator: { kind: 'role', role: 'button', name: 'Déplacer Ship v1' },
      destinationLocator: { kind: 'testId', value: 'drop-done' },
    });
    expect(keyframe?.gesture).toMatchObject({
      targetLocator: { kind: 'role', role: 'button', name: 'Déplacer Ship v1' },
      destinationLocator: { kind: 'testId', value: 'drop-done' },
    });
  });

  it('omits the value of a gesture that has none', async () => {
    const keyframe = await new KeyframeCapturer(fakePage().scripting, bundle).beforeGesture({ verb: 'click', element: 'save' });
    expect(keyframe?.gesture).not.toHaveProperty('value');
  });

  it('places the source and the drop zone of a drag and drop in the same keyframe', async () => {
    const page = fakePage();
    const keyframe = await new KeyframeCapturer(page.scripting, bundle).beforeGesture({ verb: 'dragTo', element: 'card', destination: 'done-column' });

    expect(page.calls.some((call) => call.element === 'done-column' && call.source.includes("setAttribute('data-semantic-replay-destination'"))).toBe(true);
    expect(keyframe?.gesture).toEqual({
      verb: 'dragTo',
      target: { nodeId: 42, box: { x: 10, y: 20, width: 100, height: 30 } },
      destination: { nodeId: 77, box: { x: 400, y: 20, width: 200, height: 500 } },
    });
  });

  it('captures a key press without a target: it acts on the focused element', async () => {
    const page = fakePage();
    const keyframe = await new KeyframeCapturer(page.scripting, bundle).beforeGesture({ verb: 'press', value: 'Escape' });

    expect(keyframe?.gesture).toEqual({ verb: 'press', value: 'Escape', target: {} });
    expect(page.calls.at(-1)?.element).toBeUndefined();
  });

  it('asks the page for the focused element on a key press only, the element the key acts on', async () => {
    const page = fakePage();
    const capturer = new KeyframeCapturer(page.scripting, bundle);
    await capturer.beforeGesture({ verb: 'press', value: 'Enter' });
    const pressed = page.calls.at(-1)?.source;
    await capturer.beforeGesture({ verb: 'click', element: 'save' });
    const clicked = page.calls.at(-1)?.source;
    await capturer.outcome();

    expect(pressed).toBe(captureSourceOf({}, true));
    expect(clicked).toBe(captureSourceOf());
    expect(page.calls.at(-1)?.source).toBe(captureSourceOf());
  });

  it('asks the page where each element stands among the scope roots the pages declare, beside their containers and targets', async () => {
    const page = fakePage();
    const capturer = new KeyframeCapturer(page.scripting, bundle);
    capturer.noteContainers(['li.order']);
    capturer.noteTargets(['.count']);
    capturer.noteScopes(['main', 'header']);
    await capturer.beforeGesture({ verb: 'click', element: 'save' });

    expect(page.calls.at(-1)?.source).toBe(captureSourceOf({ containers: ['li.order'], targets: ['.count'], scopes: ['main', 'header'] }));
    expect(page.calls.at(-1)?.source).toContain('["main","header"]');
  });

  it('keeps the capture of a drag and drop whose drop zone could not be marked', async () => {
    const page = fakePage({ destinationFailing: true });
    const keyframe = await new KeyframeCapturer(page.scripting, bundle).beforeGesture({ verb: 'dragTo', element: 'card', destination: 'gone' });

    expect(keyframe?.gesture?.target).toEqual({ nodeId: 42, box: { x: 10, y: 20, width: 100, height: 30 } });
    expect(keyframe?.gesture).not.toHaveProperty('destination');
  });

  it('returns no keyframe, without throwing, when the page cannot be captured', async () => {
    const capturer = new KeyframeCapturer(fakePage({ failing: true }).scripting, bundle);
    await expect(capturer.beforeGesture({ verb: 'click', element: 'save' })).resolves.toBeUndefined();
    await expect(capturer.outcome()).resolves.toBeUndefined();
  });

  it('marks what the assertion read and returns it as elements of the keyframe', async () => {
    const page = fakePage({ highlighting: true });
    const projection = { subject: '/tasks::taskList', select: '.task', selectKind: 'css' as const, data: '(e) => ({})', mode: 'state' as const, capture: false };
    const keyframe = await new KeyframeCapturer(page.scripting, bundle).outcome([{ projection, items: [{ title: 'Write tests' }] }]);

    expect(page.located).toEqual(['/tasks::taskList']);
    expect(keyframe?.highlights).toEqual([{ matched: true, nodeId: 100 }]);
  });

  it('adds no highlight when the tool cannot locate', async () => {
    const projection = { subject: 'x', select: '.x', selectKind: 'css' as const, data: '(e) => ({})', mode: 'state' as const, capture: false };
    const keyframe = await new KeyframeCapturer(fakePage().scripting, bundle).outcome([{ projection }]);
    expect(keyframe).not.toHaveProperty('highlights');
  });
});
