import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { beforeAll, describe, expect, it } from 'vitest';
import RunSummaryFormatter from '../../src/entry-points/formatters/run-summary-formatter';
import { Actors, formatterHelpers, Given, initSemantics, SummaryFormatter, type IFormatterOptions } from '../../src/index';
import { playFeature, type PlayedFeature } from './play-feature';

const FEATURE = `Feature: Orders

  Scenario: A cart paid twice
    Given the cart is paid twice
`;

function declareSuite(): void {
  initSemantics({ actors: { customer: Actors.Human } });
  Given('the cart is paid twice', () => {
    throw new Error('the cart is paid already');
  });
}

const asWritten = (text: string): string => text;
const colorFns: IFormatterOptions['colorFns'] = {
  forStatus: () => asWritten, location: asWritten, tag: asWritten, diffAdded: asWritten, diffRemoved: asWritten, errorMessage: asWritten, errorStack: asWritten,
};

/** What a formatter prints of a run, given its messages again as Cucumber gives them. */
function printedBy(Formatter: typeof SummaryFormatter, { envelopes, support }: PlayedFeature): string {
  const eventBroadcaster = new EventEmitter();
  let printed = '';
  void new Formatter({
    colorFns,
    cwd: process.cwd(),
    eventBroadcaster,
    eventDataCollector: new formatterHelpers.EventDataCollector(eventBroadcaster),
    log: (text) => void (printed += String(text)),
    parsedArgvOptions: {},
    snippetBuilder: undefined as never,
    stream: new PassThrough(),
    cleanup: async () => undefined,
    supportCodeLibrary: support,
  });
  for (const envelope of envelopes) eventBroadcaster.emit('envelope', envelope);
  return printed;
}

describe('the summary semantic-cucumber run prints of a scenario that failed', () => {
  let ofTheLibrary = '';
  let ofCucumber = '';

  beforeAll(async () => {
    const played = await playFeature(FEATURE, declareSuite);
    ofTheLibrary = printedBy(RunSummaryFormatter, played);
    ofCucumber = printedBy(SummaryFormatter, played);
  }, 60_000);

  it('names the scenario, its step and its error, then counts them as Cucumber does', () => {
    for (const said of ['Scenario: A cart paid twice', 'Given the cart is paid twice', 'Error: the cart is paid already', '1 scenario (1 failed)']) {
      expect(ofTheLibrary).toContain(said);
    }
  });

  it('leaves out the hooks that passed and the frames of the library, which Cucumber prints', () => {
    const hook = /(Before|After) #/;
    const frameOfTheLibrary = /^\s+at .*packages\/cucumber\//m;

    expect(ofCucumber).toMatch(hook);
    expect(ofCucumber).toMatch(frameOfTheLibrary);
    expect(ofTheLibrary).not.toMatch(hook);
    expect(ofTheLibrary).not.toMatch(frameOfTheLibrary);
  });
});
