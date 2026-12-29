import { afterEach, describe, expect, it } from 'vitest';
import { back } from '@semantic-cucumber/system';
import { httpDriver, forgetDrivers, WiremockDriver } from '@semantic-cucumber/system/internal';
import { Actors, initSemantics, type Infra } from '../src';
import { executionLog } from '../src/runtime/observation/execution-log';

afterEach(() => {
  forgetDrivers();
  executionLog.reset();
});

class Member extends Actors.Human {}

// initSemantics cannot run to the end outside a Cucumber runner (`defineParameterType` needs an active instance), but
// the infra's `activate()` comes before it by design. Wiring the transports follows `defineActors` and is
// checked by the integration bench, not here.
function initSemanticsUntilRunner(options: Parameters<typeof initSemantics>[0]): void {
  try {
    initSemantics(options);
  } catch {
    // Expected: defineParameterType outside a Cucumber runner.
  }
}

describe('initSemantics({ infra })', () => {
  it('activates the infra before anything else', () => {
    let activated = false;
    const infra: Infra = { activate: () => { activated = true; } };

    initSemanticsUntilRunner({ actors: { member: Member }, infra });

    expect(activated).toBe(true);
  });

  it('registers the drivers the infra carries, which systems find by family', () => {
    const infra = back().withExternalApis({ mockUrl: 'http://localhost:8081' });

    initSemanticsUntilRunner({ actors: { member: Member }, infra });

    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
  });

  it('stays optional: a call without infra leaves the registry alone', () => {
    const infra = back().withExternalApis({ mockUrl: 'http://localhost:8081' });
    initSemanticsUntilRunner({ actors: { member: Member }, infra });

    initSemanticsUntilRunner({ actors: { member: Member } });

    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
  });

  it("notes that the run cannot record its tests' calls to the application when the infra gives no address of it", () => {
    const send = async () => ({ status: 200, headers: {}, body: undefined });
    const unrecorded = (infra: ReturnType<typeof back>): boolean => {
      initSemanticsUntilRunner({ actors: { member: Member }, infra });
      return executionLog.snapshotSutCallsUnrecorded();
    };

    expect(unrecorded(back())).toBe(true);
    expect(unrecorded(back({ send }))).toBe(true);
    expect(unrecorded(back({ baseUrl: 'http://localhost:8081' }))).toBe(false);
    expect(unrecorded(back({ send, baseUrl: 'http://localhost:8081' }))).toBe(false);
  });
});
