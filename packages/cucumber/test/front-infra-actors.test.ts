import { afterEach, describe, expect, it } from 'vitest';
import { back, front } from '@semantic-cucumber/system';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { Actors as BackActors, initSemantics } from '../src';
import { Actors } from '../src/entry-points/front';

afterEach(() => forgetDrivers());

class Member extends BackActors.Human {}
class Shopper extends Actors.Human {}

// Outside a Cucumber runner initSemantics always throws in the end: only what it says tells the refusal.
function refusalOf(options: Parameters<typeof initSemantics>[0]): string {
  try {
    initSemantics(options);
  } catch (error) {
    return (error as Error).message;
  }
  return '';
}

describe('the actors given to a front', () => {
  const infra = front({ baseUrl: 'http://localhost:4200' });

  it('are refused when they come from the actors of a back, with the import to write', () => {
    const refusal = refusalOf({ actors: { member: Member }, infra });

    expect(refusal).toContain('Actor "member" (Member)');
    expect(refusal).toContain("import { Actors } from '@semantic-cucumber/cucumber/front';");
  });

  it('are refused as well when the anonymous one is that of a back', () => {
    expect(refusalOf({ actors: { visitor: BackActors.Anonymous }, infra })).toContain('Actor "visitor"');
  });

  it('are accepted when they come from the entry of the front', () => {
    expect(refusalOf({ actors: { shopper: Shopper, visitor: Actors.Anonymous }, infra })).not.toContain('Actor "');
  });

  it('leave a back alone', () => {
    expect(refusalOf({ actors: { member: Member }, infra: back({ baseUrl: 'http://localhost:3000' }) })).not.toContain('Actor "');
  });
});
