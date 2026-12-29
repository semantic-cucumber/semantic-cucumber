import type { BoxAnswer, BoxPart, BoxRequest, BoxStep, BoxView, Intention } from '@semantic-cucumber/cucumber/lsp-protocol';

import { escapeHtml } from './escape-html';
import { httpStatusClass } from './http-status-class';
import { actorCodicon, systemIcon } from './icons';
import type { ViewLinks } from './view-links';

type DrawnBox = Exclude<BoxView, { unavailable: string }>;

const CARD_STATES: Readonly<Partial<Record<Intention, string>>> = { notRun: 'notProduced', failed: 'failed', unchecked: 'unchecked', absence: 'absence' };
const STATUS_ICONS: Readonly<Partial<Record<Intention, string>>> = { passed: 'pass-filled', failed: 'error', notRun: 'debug-step-over' };

export function renderBoxView(box: DrawnBox, links: ViewLinks): string {
  const { labels } = box;
  const byEvent = box.triggers.some((trigger) => actorCodicon(trigger.intention) === undefined);
  const triggers = box.triggers.length === 0 ? `<div class="empty">${escapeHtml(labels.noTrigger)}</div>` : box.triggers.map((trigger) => renderTrigger(trigger, labels.payload, links)).join('');
  const inputs = box.inputs.length === 0 ? `<div class="empty">${escapeHtml(labels.noInput)}</div>` : box.inputs.map((card) => renderCard(card, labels.payload, links)).join('');
  const core = renderCore(box, links);
  const outputs = box.outputs.length === 0 ? `<div class="empty">${escapeHtml(labels.noOutput)}</div>` : box.outputs.map((card, index) => renderCard(card, labels.payload, links, card.answer === undefined ? undefined : index)).join('');
  const returns = box.outputs.flatMap((card, index) => (card.answer === undefined ? [] : [renderReturn(card.answer, index)]));
  const nothingSaid = box.outcomes.length === 0 && box.expectedOutcome === undefined;
  const outcomes = nothingSaid || byEvent ? '' : renderOutcomes(box);
  const { uncalledStubs, steps, requests } = box.sections;
  const stubs =
    uncalledStubs === undefined ? '' : `<div class="stubs"><i class="codicon codicon-warning"></i> ${escapeHtml(uncalledStubs.heading)}: ${uncalledStubs.stubs.map((stub) => `<code>${escapeHtml(stub)}</code>`).join(', ')}</div>`;
  const stepItems = steps.steps.map((step) => renderStep(step, links)).join('');
  const exchanges = requests.requests.length === 0 ? '' : `<h3>${escapeHtml(requests.heading)}</h3>${requests.requests.map((request) => renderRequest(request, labels)).join('')}`;
  return (
    `<div class="viewport"><div class="stage${byEvent ? ' by-event' : ''}${returns.length === 0 ? '' : ' has-returns'}" id="stage"${returns.length === 0 ? '' : ` style="--returns:${returns.length}"`}><svg class="wires" id="wires"></svg>` +
    `<div class="triggers">${triggers}</div>` +
    `<div class="side in"><div class="side-title">${escapeHtml(labels.inputs)}</div>${inputs}</div>${core}` +
    `<div class="side out"><div class="side-title">${escapeHtml(labels.outputs)}</div>${outputs}</div>${returns.join('')}${outcomes}</div></div>${stubs}` +
    `<section class="gherkin" id="gherkin" hidden><ol>${stepItems}</ol>${exchanges}</section>`
  );
}

function renderCore(box: DrawnBox, links: ViewLinks): string {
  const { run, useCase, labels } = box;
  const status =
    run.status === undefined
      ? ''
      : `<span class="pill ${run.status.intention ?? ''}"><i class="codicon codicon-${STATUS_ICONS[run.status.intention ?? 'text'] ?? 'question'}"></i> ${escapeHtml(run.status.text)}</span>`;
  const duration = run.duration === undefined ? '' : `<span class="muted"> · ${escapeHtml(run.duration)}</span>`;
  return (
    `<div class="core" id="core">${status}${duration}<div class="core-kind">${escapeHtml(labels.useCase)}</div>` +
    `<div class="core-name">${links.text(useCase.title)}</div>` +
    useCase.alsoPerforms.map((other) => `<div class="core-also">+ ${links.text(other)}</div>`).join('') +
    `<div class="core-sub">${escapeHtml(useCase.subtitle)}</div>` +
    `<div class="core-hint"><i class="codicon codicon-chevron-down"></i> ${escapeHtml(labels.showSteps)}</div></div>`
  );
}

function renderTrigger(trigger: BoxPart, payloadLabel: string, links: ViewLinks): string {
  const icon = actorCodicon(trigger.intention) ?? 'mail';
  const type = trigger.kind === undefined ? '' : `<div class="card-type">${escapeHtml(trigger.kind)}</div>`;
  return `<div class="trigger"><i class="codicon codicon-${icon} card-icon"></i><div class="card-name">${links.link(escapeHtml(trigger.name.text), trigger.name.link)}</div>${type}${payloadsOf(trigger, payloadLabel)}</div>`;
}

function renderReturn(answer: BoxAnswer, output: number): string {
  const tone = answer.down ? ' down' : /^\d/.test(answer.label) ? ` ${httpStatusClass(answer.label)}` : '';
  return `<div class="return${tone}" data-return="${output}" title="${escapeHtml(answer.title)}">${escapeHtml(answer.label)}</div>`;
}

function renderCard(card: BoxPart, payloadLabel: string, links: ViewLinks, answerAt?: number): string {
  const state = CARD_STATES[card.intention];
  const icon = card.intention === 'absence' ? 'circle-slash' : systemIcon(card.systemKind);
  const type = card.kind === undefined ? '' : `<div class="card-type">${escapeHtml(card.kind)}</div>`;
  const label = card.label === undefined ? '' : `<div class="card-label">${escapeHtml(card.label)}</div>`;
  return (
    `<div class="card${state === undefined ? '' : ` ${state}`}"${answerAt === undefined ? '' : ` data-answer="${answerAt}"`}><i class="codicon codicon-${icon} card-icon"></i>` +
    `<div class="card-name">${links.link(breakable(card.name.text), card.name.link)}</div>${type}${label}${payloadsOf(card, payloadLabel)}</div>`
  );
}

function payloadsOf(part: BoxPart, label: string): string {
  if (part.payloads.length === 0) return '';
  const count = part.payloads.length > 1 ? ` ×${part.payloads.length}` : '';
  return `<button type="button" class="payload" data-payload>◉ ${escapeHtml(label)}${count}</button><template>${part.payloads.map((payload) => `<pre>${escapeHtml(payload)}</pre>`).join('')}</template>`;
}

function renderStep(step: BoxStep, links: ViewLinks): string {
  const failed = step.status !== undefined && step.status.intention === 'failed';
  const classes = [step.plain ? 'plain' : '', failed ? 'failed' : ''].filter(Boolean).join(' ');
  const message = step.message === undefined ? '' : `<pre class="message">${escapeHtml(step.message)}</pre>`;
  return `<li${classes === '' ? '' : ` class="${classes}"`}><span class="role">${escapeHtml(step.keyword)}</span>${links.text(step.text)}${renderStepStatus(step.status)}${message}</li>`;
}

function renderStepStatus(status: BoxStep['status']): string {
  if (status === undefined) return '';
  const intention = status.intention ?? 'text';
  return `<span class="step-status ${intention}"><span class="said-apart">: </span><i class="codicon codicon-${STATUS_ICONS[intention] ?? 'question'}" aria-hidden="true"></i> ${escapeHtml(status.text)}</span>`;
}

function renderRequest(exchange: BoxRequest, labels: DrawnBox['labels']): string {
  const status = exchange.status === undefined ? '' : ` <span class="http-inline ${httpStatusClass(exchange.status.text)}">${escapeHtml(exchange.status.text)}</span>`;
  const head = `<code>${escapeHtml(exchange.title)}</code>${status}`;
  const parts = [
    ...(exchange.request === undefined ? [] : [`<div class="muted">${escapeHtml(labels.request)}</div><pre>${escapeHtml(exchange.request)}</pre>`]),
    ...(exchange.response === undefined ? [] : [`<div class="muted">${escapeHtml(labels.response)}</div><pre>${escapeHtml(exchange.response)}</pre>`]),
  ];
  return parts.length === 0 ? `<div class="request">${head}</div>` : `<details class="request"><summary>${head}</summary>${parts.join('')}</details>`;
}

function breakable(name: string): string {
  return escapeHtml(name).replace(/([.:/])/g, '$1<wbr>');
}

function renderOutcomes(box: DrawnBox): string {
  const unexpected = box.expectedOutcome !== undefined;
  const codes = box.outcomes.map((code) => `<div class="http-code ${unexpected ? 'ko' : httpStatusClass(code)}">${escapeHtml(code)}</div>`).join('');
  if (!unexpected) return `<div class="http" id="http">${codes}</div>`;
  return `<div class="http unexpected" id="http">${codes}<div class="http-label">${escapeHtml(box.expectedOutcome)}</div></div>`;
}
