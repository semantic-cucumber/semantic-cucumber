import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { ReplayRecorder } from '../../../src/runtime/replay/replay-recorder';

const keyframe = (url: string): Adapters.DomKeyframe => ({
  moment: 'gesture',
  url,
  viewport: { width: 1280, height: 720 },
  scroll: { x: 0, y: 0 },
  snapshot: {},
});

describe('ReplayRecorder', () => {
  it('keeps each target waited for with the step it was waited for in, none outside a step, until the scenario ends', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.acceptLandmark({ kind: 'testId', value: 'before-any-step' }, '/');
    recorder.enterStep(0, 'context');
    recorder.acceptLandmark({ kind: 'testId', value: 'signed-in-as' }, '/orders');
    recorder.leaveStep();

    expect(recorder.takeLandmarks()).toEqual([{ step: 0, locator: { kind: 'testId', value: 'signed-in-as' }, url: '/orders' }]);
    expect(recorder.takeLandmarks()).toEqual([]);
  });

  it('attaches each image to the current step and its role', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.enterStep(1, 'action');
    recorder.accept(keyframe('/a'));
    recorder.enterStep(2, 'outcome');
    recorder.accept(keyframe('/b'));

    expect(recorder.end().map(({ url, step, role }) => ({ url, step, role }))).toEqual([
      { url: '/a', step: 1, role: 'action' },
      { url: '/b', step: 2, role: 'outcome' },
    ]);
  });

  // What crosses a page inside a use case and what only gestures touch are told apart by this mark.
  it('marks each image with the use case of the screen playing when it was taken, none outside one', () => {
    let playing: string | undefined = 'Place the order';
    const recorder = new ReplayRecorder({ useCasePlaying: () => playing });
    recorder.begin();
    recorder.enterStep(1, 'action');
    recorder.accept(keyframe('/cart'));
    playing = undefined;
    recorder.accept(keyframe('/orders'));

    expect(recorder.end().map(({ url, useCase }) => ({ url, useCase }))).toEqual([
      { url: '/cart', useCase: 'Place the order' },
      { url: '/orders', useCase: undefined },
    ]);
  });

  // The page an actor reaches counts in the state it was in then: a visitor signed in by the form is no longer anonymous.
  it('marks each image with who was acting on the screen and as what, nothing before the first gesture', () => {
    let acting: { actor: string; authenticated: boolean } | undefined;
    const recorder = new ReplayRecorder({ actingNow: () => acting });
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept(keyframe('/'));
    acting = { actor: 'visitor', authenticated: false };
    recorder.accept(keyframe('/login'));
    acting = { actor: 'visitor', authenticated: true };
    recorder.accept(keyframe('/albums'));

    expect(recorder.end().map(({ url, act }) => ({ url, act }))).toEqual([
      { url: '/', act: undefined },
      { url: '/login', act: { actor: 'visitor', authenticated: false } },
      { url: '/albums', act: { actor: 'visitor', authenticated: true } },
    ]);
  });

  // The sign-in prepares the actor, as a Given would: its pages are crossed by no use case, and nobody acts there yet.
  it('marks an image taken while the actor signs in with who signs in, and neither the use case playing nor who acts', () => {
    let signingIn: string | undefined = 'Alice';
    const recorder = new ReplayRecorder({
      useCasePlaying: () => 'Place the order',
      actingNow: () => ({ actor: 'customer', authenticated: true }),
      actorSigningIn: () => signingIn,
    });
    recorder.begin();
    recorder.enterStep(1, 'action');
    recorder.accept(keyframe('/sign-in'));
    signingIn = undefined;
    recorder.accept(keyframe('/cart'));

    expect(recorder.end().map(({ url, useCase, act, signingIn }) => ({ url, useCase, act, signingIn }))).toEqual([
      { url: '/sign-in', useCase: undefined, act: undefined, signingIn: 'Alice' },
      { url: '/cart', useCase: 'Place the order', act: { actor: 'customer', authenticated: true }, signingIn: undefined },
    ]);
  });

  it('starts a scenario that opens on a navigation from a blank page, at the app’s default address', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.enterStep(0, 'action');
    const leftover = { ...keyframe('http://localhost:4300/tasks'), scroll: { x: 0, y: 120 }, gesture: { verb: 'navigate' as const, value: 'http://localhost:4300/tasks', target: {} } };
    recorder.accept(leftover);
    recorder.accept({ ...leftover, url: 'http://localhost:4300/tasks' });

    const [opening, later] = recorder.end();
    expect(opening).toMatchObject({ url: 'http://localhost:4300/', snapshot: null, scroll: { x: 0, y: 0 } });
    expect(later).toMatchObject({ url: 'http://localhost:4300/tasks', snapshot: {} });
  });

  it('starts a scenario that opens on a navigation from the app’s default page, captured at opening', () => {
    const home = { ...keyframe('http://localhost:4300/'), moment: 'outcome' as const, snapshot: { home: true } };
    const recorder = new ReplayRecorder({ startingPage: () => home });
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept({ ...keyframe('http://localhost:4300/tasks'), gesture: { verb: 'navigate', value: 'http://localhost:4300/tasks', target: {} } });

    expect(recorder.end()[0]).toMatchObject({ moment: 'gesture', url: 'http://localhost:4300/', snapshot: { home: true }, gesture: { verb: 'navigate' } });
  });

  it('starts the scenario with the inventory of the default page, not that of the page left behind', () => {
    const home = { ...keyframe('http://localhost:4300/'), interactives: [{ role: 'link', name: 'Tasks', structure: 'nav' }] };
    const recorder = new ReplayRecorder({ startingPage: () => home });
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept({ ...keyframe('http://localhost:4300/tasks'), interactives: [{ role: 'button', name: 'Leftover', structure: 'bar' }], gesture: { verb: 'navigate', value: 'http://localhost:4300/tasks', target: {} } });

    expect(recorder.end()[0]!.interactives).toEqual([{ role: 'link', name: 'Tasks', structure: 'nav' }]);
  });

  it('starts the scenario with what the default page told of its screen, not what the page left behind told', () => {
    const home = { ...keyframe('http://localhost:4300/'), interactives: [], screen: { scopeRoots: ['header'] } };
    const recorder = new ReplayRecorder({ startingPage: () => home });
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept({ ...keyframe('http://localhost:4300/tasks'), interactives: [], screen: { scopeRoots: ['main'], cut: true as const }, gesture: { verb: 'navigate', value: 'http://localhost:4300/tasks', target: {} } });

    expect(recorder.end()[0]!.screen).toEqual({ scopeRoots: ['header'] });
  });

  it('tells nothing of the screen of the blank page a scenario starts from', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept({ ...keyframe('http://localhost:4300/tasks'), interactives: [], screen: { scopeRoots: ['main'] }, gesture: { verb: 'navigate', value: 'http://localhost:4300/tasks', target: {} } });

    expect(recorder.end()[0]!.screen).toBeUndefined();
  });

  it('gives no inventory to the blank page a scenario starts from', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept({ ...keyframe('http://localhost:4300/tasks'), interactives: [{ role: 'button', name: 'Leftover', structure: 'bar' }], gesture: { verb: 'navigate', value: 'http://localhost:4300/tasks', target: {} } });

    expect(recorder.end()[0]!.interactives).toBeUndefined();
  });

  it('does not start from the default page of another app', () => {
    const recorder = new ReplayRecorder({ startingPage: () => ({ ...keyframe('http://localhost:9999/'), snapshot: { other: true } }) });
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept({ ...keyframe('http://localhost:4300/tasks'), gesture: { verb: 'navigate', value: 'http://localhost:4300/tasks', target: {} } });

    expect(recorder.end()[0]).toMatchObject({ url: 'http://localhost:4300/', snapshot: null });
  });

  it('keeps the captured page when the scenario does not open on a navigation', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept({ ...keyframe('http://localhost:4300/tasks'), gesture: { verb: 'click', target: {} } });
    expect(recorder.end()[0]).toMatchObject({ snapshot: {} });
  });

  it('drops an image taken outside any step rather than attribute it to the wrong one', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.accept(keyframe('/hook'));
    recorder.enterStep(0, 'context');
    recorder.leaveStep();
    recorder.accept(keyframe('/after-step'));

    expect(recorder.end()).toEqual([]);
  });

  it('records nothing outside a scenario', () => {
    const recorder = new ReplayRecorder();
    recorder.enterStep(0, 'action');
    recorder.accept(keyframe('/x'));

    expect(recorder.end()).toEqual([]);
  });

  it('starts empty again at each scenario', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.enterStep(0, 'action');
    recorder.accept(keyframe('/first'));
    recorder.end();

    recorder.begin();
    expect(recorder.end()).toEqual([]);
  });

  it('omits the role of a step with the generic keyword', () => {
    const recorder = new ReplayRecorder();
    recorder.begin();
    recorder.enterStep(0);
    recorder.accept(keyframe('/x'));

    expect(recorder.end()[0]).not.toHaveProperty('role');
  });
});
