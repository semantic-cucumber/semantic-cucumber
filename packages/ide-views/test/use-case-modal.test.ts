import { describe, expect, it } from 'vitest';

import { renderUseCaseModal, type UseCaseModalTexts } from '../src/use-case-modal';

const texts: UseCaseModalTexts = {
  question: 'Which use case does this scenario test?',
  observeUseCase: 'Observe the use case “{useCase}”?',
  observeScenario: 'Observe this scenario?',
  intro: 'This migration assistant runs the scenario and listens to everything it touches. In a few clicks, you can then fill the gaps.',
  note: 'A use case is the feature under test, not this scenario: a scenario plays one variant of it.',
  field: 'Use case: pick one of the project or describe a new one',
  newUseCase: 'New use case',
  more: '{count} more: type to filter',
  example: 'e.g. Place an order',
  start: 'Start the observation',
  notNow: 'Not now',
  running: 'Observing the scenario',
  startingEnvironment: 'Starting the run…',
  failed: 'The observation did not go through',
  close: 'Close',
};

const USE_CASES = [
  { name: 'cancelOrder', description: 'Cancel an order', inDomain: true },
  { name: 'placeOrder', description: 'Place an order', inDomain: true },
  { name: 'reserveStock', description: 'Reserve the stock', inDomain: false },
];

describe('the question of the use case a scenario tests, asked before it is observed', () => {
  const html = renderUseCaseModal({ label: 'Run', useCases: USE_CASES }, undefined, texts);

  it('tells what the assistant of the migration does before it asks', () => {
    expect(html.indexOf('<p class="use-case-intro">This migration assistant runs the scenario')).toBeLessThan(html.indexOf('id="new-use-case"'));
  });

  it('asks it with the note that tells a use case from a scenario', () => {
    expect(html).toContain('<h2 id="use-case-question">Which use case does this scenario test?</h2>');
    expect(html).toContain('<p class="use-case-note">A use case is the feature under test, not this scenario: a scenario plays one variant of it.</p>');
  });

  it('keeps the use cases offered in a list of their own under the field, hidden until it is clicked', () => {
    expect(html).toContain('<div class="use-case-field"><input type="text" id="new-use-case"');
    expect(html).toContain('<div class="use-cases" id="use-cases" role="listbox" hidden>');
    expect(html.indexOf('id="use-cases"')).toBeLessThan(html.indexOf('</div><div class="modal-actions">'));
  });

  it('marks a new use case beside the name of the field, where it moves nothing', () => {
    expect(html).toContain('<label for="new-use-case">Use case: pick one of the project or describe a new one<span class="use-case-new" id="use-case-new" hidden>New use case</span></label>');
  });

  it('offers the use cases of the project under the field, those of the domain of the feature first, each by its description and its name', () => {
    expect(html.indexOf('id="new-use-case"')).toBeLessThan(html.indexOf('data-use-case="cancelOrder"'));
    expect(html.indexOf('data-use-case="cancelOrder"')).toBeLessThan(html.indexOf('data-use-case="reserveStock"'));
    expect(html).toContain('<button type="button" class="use-case" role="option" tabindex="-1" data-use-case="placeOrder" data-in-domain="true"><span>Place an order</span><code>placeOrder</code></button>');
    expect(html).toContain('<button type="button" class="use-case" role="option" tabindex="-1" data-use-case="reserveStock" data-in-domain="false"><span>Reserve the stock</span><code>reserveStock</code></button>');
  });

  it('says how many use cases the filter leaves out, and that what is typed is a new one when it is none of them', () => {
    expect(html).toContain('<p class="use-case-more" id="use-case-more" data-text="{count} more: type to filter" hidden></p>');
  });

  it('takes a new use case described in a sentence, with an example from the bench', () => {
    expect(html).toContain('<input type="text" id="new-use-case" placeholder="e.g. Place an order" autocomplete="off" role="combobox" aria-controls="use-cases" aria-autocomplete="list">');
  });

  it('starts the observation once a use case is chosen or described, and lets it wait', () => {
    expect(html).toContain('<button type="button" class="action primary" id="start-observation" disabled>Start the observation</button>');
    expect(html).toContain('<button type="button" class="action" id="not-now">Not now</button>');
  });
});

describe('the observation offered for a scenario whose When already plays its use case', () => {
  const html = renderUseCaseModal({ label: 'Run' }, 'Place an order', texts);

  it('asks to observe that use case, with what the assistant does, and nothing to choose', () => {
    expect(html).toContain('<h2 id="use-case-question">Observe the use case “Place an order”?</h2>');
    expect(html).toContain('<p class="use-case-intro">This migration assistant runs the scenario');
    expect(html).not.toContain('id="new-use-case"');
  });

  it('starts the observation at once, or lets it wait', () => {
    expect(html).toContain('<button type="button" class="action primary" id="start-observation">Start the observation</button>');
    expect(html).toContain('<button type="button" class="action" id="not-now">Not now</button>');
  });

  it('asks to observe the scenario when its When names no use case to show', () => {
    expect(renderUseCaseModal({ label: 'Run' }, undefined, texts)).toContain('<h2 id="use-case-question">Observe this scenario?</h2>');
  });
});

describe('the run the dialog follows once the observation is started', () => {
  const asking = renderUseCaseModal({ label: 'Run', useCases: USE_CASES }, undefined, texts);
  const confirming = renderUseCaseModal({ label: 'Run' }, 'Place an order', texts);

  it('holds, beside the question, the view of the run, hidden until it starts', () => {
    for (const html of [asking, confirming]) {
      expect(html).toContain('<div class="ask-view" id="ask-view">');
      expect(html).toContain('<div class="run-view" id="run-view" hidden><h2>Observing the scenario</h2>');
    }
  });

  it('shows what the run does with its environment, then each step of the scenario as it goes, and the time spent', () => {
    expect(asking).toContain('<p class="run-environment" id="run-environment">Starting the run…</p>');
    expect(asking).toContain('<ol class="run-steps" id="run-steps"></ol>');
    expect(asking).toContain('<span class="run-elapsed" id="run-elapsed"></span>');
  });

  it('keeps a place for why the run failed and what to do, closed by the author', () => {
    expect(asking).toContain('<div class="run-failure" id="run-failure" hidden><h3>The observation did not go through</h3><p class="run-cause" id="run-cause"></p><p class="run-action" id="run-action"></p><pre class="run-details" id="run-details"></pre></div>');
    expect(asking).toContain('<button type="button" class="action" id="run-close" hidden>Close</button>');
  });
});

describe('a use case whose description holds what a replacement would read as a pattern', () => {
  it('is named as it is written', () => {
    expect(renderUseCaseModal({ label: 'Run' }, 'Pay $& now', texts)).toContain('Pay $&#38; now');
  });
});
