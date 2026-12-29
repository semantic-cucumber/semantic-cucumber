import { describe, expect, it } from 'vitest';

import { renderBoxView } from '../src/box-view-html';
import { ViewLinks } from '../src/view-links';

import { BOX } from './run-views.fixture';

describe('the Box of a scenario', () => {
  const links = new ViewLinks();
  const html = renderBoxView(BOX, links);

  it('puts the actor above, its kind given, its name leading to its class', () => {
    expect(html).toContain('<div class="trigger"><i class="codicon codicon-person card-icon"></i><div class="card-name"><a href="#" data-command="0">Customer</a></div><div class="card-type">human actor</div></div>');
  });

  it('draws an event received, not an actor, as a mail', () => {
    const byEvent = renderBoxView({ ...BOX, triggers: [{ name: { text: 'order.confirmed' }, kind: 'event', intention: 'system', payloads: [] }] }, new ViewLinks());
    expect(byEvent).toContain('<div class="stage by-event" id="stage">');
    expect(byEvent).toContain('<i class="codicon codicon-mail card-icon"></i>');
  });

  it('draws each input with the icon of its family, what the run did with it and its payloads to open', () => {
    expect(html).toContain(
      '<div class="card"><i class="codicon codicon-database card-icon"></i><div class="card-name"><a href="#" data-command="1">db:<wbr>shipments</a></div><div class="card-type">SQL database</div><div class="card-label">shipmentsDb</div>' +
        '<button type="button" class="payload" data-payload>◉ payload</button><template><pre>{&#34;id&#34;:1}</pre></template></div>',
    );
  });

  it('draws an output not produced, failed, not checked or absent each its own way', () => {
    expect(html).toContain('<div class="card notProduced">');
    expect(html).toContain('<div class="card failed">');
    expect(html).toContain('<div class="card unchecked">');
    expect(html).toContain('<div class="card absence"><i class="codicon codicon-circle-slash card-icon"></i>');
  });

  it('puts the use case at the centre with how the run went, the other use cases it performs, the scenario below', () => {
    expect(html).toContain(
      '<div class="core" id="core"><span class="pill passed"><i class="codicon codicon-pass-filled"></i> passed</span><span class="muted"> · 16 ms</span><div class="core-kind">USE CASE</div>' +
        '<div class="core-name"><a href="#" data-command="2">Track the parcel</a></div><div class="core-also">+ Notify the customer</div><div class="core-sub">A customer tracks the parcel</div>' +
        '<div class="core-hint"><i class="codicon codicon-chevron-down"></i> Gherkin</div></div>',
    );
  });

  it('rides the statuses answered on the wire back to the actor', () => {
    expect(html).toContain('<div class="http" id="http"><div class="http-code ok">200</div><div class="http-code client">404</div></div>');
  });

  it('marks as a failure the status the act got when the scenario expected another, and says the one expected', () => {
    const unexpected = renderBoxView({ ...BOX, outcomes: ['201'], expectedOutcome: '202 expected' }, new ViewLinks());

    expect(unexpected).toContain('<div class="http unexpected" id="http"><div class="http-code ko">201</div><div class="http-label">202 expected</div></div>');
  });

  it('says no answer was recorded without a status on the wire', () => {
    const unanswered = renderBoxView({ ...BOX, outcomes: [], expectedOutcome: '202 expected · no answer recorded' }, new ViewLinks());

    expect(unanswered).toContain('<div class="http unexpected" id="http"><div class="http-label">202 expected · no answer recorded</div></div>');
  });

  it('says the stubs never called, then folds the steps and the requests below the Box', () => {
    expect(html).toContain('<div class="stubs"><i class="codicon codicon-warning"></i> Stubs never called: <code>carrier:createLabel</code></div>');
    expect(html).toContain('<li><span class="role">Given</span><a href="#" data-command="3">Alice is a customer</a></li>');
    expect(html).toContain('<li class="plain failed"><span class="role">Then</span>the clock &#60;is&#62; frozen<span class="step-status failed"><span class="said-apart">: </span><i class="codicon codicon-error" aria-hidden="true"></i> failed</span><pre class="message">boom</pre></li>');
    expect(html).toContain('<h3>Requests</h3><details class="request"><summary><code>GET /orders/o-2</code> <span class="http-inline ok">200</span></summary><div class="muted">response</div><pre>{}</pre></details><div class="request"><code>GET /health</code></div>');
  });

  it('says beside each step how it went, a step that passed or was skipped included, in words and not by a colour alone', () => {
    const played = renderBoxView(
      {
        ...BOX,
        sections: {
          ...BOX.sections,
          steps: {
            heading: 'Steps',
            steps: [
              { keyword: 'When', text: { text: 'Alice orders' }, status: { text: 'passed', intention: 'passed' }, plain: false },
              { keyword: 'Then', text: { text: 'Alice receives 202' }, status: { text: 'failed', intention: 'failed' }, message: 'boom', plain: false },
              { keyword: 'Then', text: { text: 'the stock is reserved' }, status: { text: 'skipped', intention: 'notRun' }, plain: false },
            ],
          },
        },
      },
      new ViewLinks(),
    );

    expect(played).toContain('<li><span class="role">When</span>Alice orders<span class="step-status passed"><span class="said-apart">: </span><i class="codicon codicon-pass-filled" aria-hidden="true"></i> passed</span></li>');
    expect(played).toContain('<li class="failed"><span class="role">Then</span>Alice receives 202<span class="step-status failed"><span class="said-apart">: </span><i class="codicon codicon-error" aria-hidden="true"></i> failed</span><pre class="message">boom</pre></li>');
    expect(played).toContain('<li><span class="role">Then</span>the stock is reserved<span class="step-status notRun"><span class="said-apart">: </span><i class="codicon codicon-debug-step-over" aria-hidden="true"></i> skipped</span></li>');
  });

  describe('what comes back from an output', () => {
    const title = 'Answer back to the use case.';
    const answered = (answer: { label: string; down: boolean }) =>
      renderBoxView({ ...BOX, outputs: [BOX.outputs[0]!, { name: { text: 'carrier' }, intention: 'system', payloads: [], answer: { ...answer, title } }] }, new ViewLinks());

    it('rides its own label on the stage, toned as the status the run saw, the output it leaves from marked', () => {
      const back = answered({ label: '201', down: false });

      expect(back).toContain('<div class="card" data-answer="1">');
      expect(back).toContain('<div class="return ok" data-return="1" title="Answer back to the use case.">201</div>');
    });

    it('is toned as a failure when the system is put down', () => {
      expect(answered({ label: 'down', down: true })).toContain('<div class="return down" data-return="1" title="Answer back to the use case.">down</div>');
    });

    it('stays neutral without a status', () => {
      expect(answered({ label: 'answer', down: false })).toContain('<div class="return" data-return="1" title="Answer back to the use case.">answer</div>');
    });

    it('makes room on the stage for each wire coming back', () => {
      expect(answered({ label: '201', down: false })).toContain('<div class="stage has-returns" id="stage" style="--returns:1">');
      expect(html).toContain('<div class="stage" id="stage">');
    });
  });

  it('says what a side holds when it holds nothing', () => {
    const empty = renderBoxView({ ...BOX, triggers: [], inputs: [], outputs: [] }, new ViewLinks());
    expect(empty).toContain('<div class="triggers"><div class="empty">unknown actor</div></div>');
    expect(empty).toContain('<div class="side-title">Inputs</div><div class="empty">no input</div>');
    expect(empty).toContain('<div class="side-title">Outputs</div><div class="empty">no side effect</div>');
  });
});
