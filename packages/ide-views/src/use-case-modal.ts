import type { ComposerView, UseCaseOffered } from '@semantic-cucumber/cucumber/lsp-protocol';

import { escapeHtml } from './escape-html';

export interface UseCaseModalTexts {
  readonly question: string;
  // `{useCase}` stands for the use case the When already plays.
  readonly observeUseCase: string;
  readonly observeScenario: string;
  readonly intro: string;
  readonly note: string;
  readonly field: string;
  readonly newUseCase: string;
  // `{count}` stands for the use cases the filter leaves out.
  readonly more: string;
  readonly example: string;
  readonly start: string;
  readonly notNow: string;
  readonly running: string;
  readonly startingEnvironment: string;
  readonly failed: string;
  readonly close: string;
}

export function renderUseCaseModal(observe: NonNullable<ComposerView['observe']>, playing: string | undefined, texts: UseCaseModalTexts): string {
  const intro = `<p class="use-case-intro">${escapeHtml(texts.intro)}</p>`;
  if (observe.useCases === undefined) {
    const question = playing === undefined ? texts.observeScenario : texts.observeUseCase.replace('{useCase}', () => playing);
    return `<div class="modal-card"><div class="ask-view" id="ask-view"><h2 id="use-case-question">${escapeHtml(question)}</h2>${intro}${renderActions(texts, false)}</div>${renderRunView(texts)}</div>`;
  }
  return (
    `<div class="modal-card"><div class="ask-view" id="ask-view">` +
    `<h2 id="use-case-question">${escapeHtml(texts.question)}</h2>` +
    intro +
    `<p class="use-case-note">${escapeHtml(texts.note)}</p>` +
    `<label for="new-use-case">${escapeHtml(texts.field)}<span class="use-case-new" id="use-case-new" hidden>${escapeHtml(texts.newUseCase)}</span></label>` +
    `<div class="use-case-field"><input type="text" id="new-use-case" placeholder="${escapeHtml(texts.example)}" autocomplete="off" role="combobox" aria-controls="use-cases" aria-autocomplete="list">` +
    `<div class="use-cases" id="use-cases" role="listbox" hidden>${observe.useCases.map(renderOption).join('')}` +
    `<p class="use-case-more" id="use-case-more" data-text="${escapeHtml(texts.more)}" hidden></p></div></div>` +
    renderActions(texts, true) +
    `</div>${renderRunView(texts)}</div>`
  );
}

function renderRunView(texts: UseCaseModalTexts): string {
  return (
    `<div class="run-view" id="run-view" hidden><h2>${escapeHtml(texts.running)}</h2>` +
    `<p class="run-environment" id="run-environment">${escapeHtml(texts.startingEnvironment)}</p>` +
    `<ol class="run-steps" id="run-steps"></ol>` +
    `<div class="run-failure" id="run-failure" hidden><h3>${escapeHtml(texts.failed)}</h3><p class="run-cause" id="run-cause"></p><p class="run-action" id="run-action"></p><pre class="run-details" id="run-details"></pre></div>` +
    `<div class="modal-actions"><span class="run-elapsed" id="run-elapsed"></span><button type="button" class="action" id="run-close" hidden>${escapeHtml(texts.close)}</button></div></div>`
  );
}

function renderOption(useCase: UseCaseOffered): string {
  return `<button type="button" class="use-case" role="option" tabindex="-1" data-use-case="${escapeHtml(useCase.name)}" data-in-domain="${useCase.inDomain}"><span>${escapeHtml(useCase.description)}</span><code>${escapeHtml(useCase.name)}</code></button>`;
}

function renderActions(texts: UseCaseModalTexts, waitsForAnswer: boolean): string {
  return (
    `<div class="modal-actions"><button type="button" class="action" id="not-now">${escapeHtml(texts.notNow)}</button>` +
    `<button type="button" class="action primary" id="start-observation"${waitsForAnswer ? ' disabled' : ''}>${escapeHtml(texts.start)}</button></div>`
  );
}

