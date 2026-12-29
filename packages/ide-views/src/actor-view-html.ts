import type { ActorSection, ActorUseCase, ActorView } from '@semantic-cucumber/cucumber/lsp-protocol';

import { escapeHtml } from './escape-html';
import { actorSvg } from './icons';
import type { ViewLinks } from './view-links';

export function renderActorView(view: ActorView, links: ViewLinks): string {
  if ('unavailable' in view) return `<p class="empty">${escapeHtml(view.unavailable)}</p>`;
  const actors = view.actors.map((actor) => renderActor(actor, links)).join('');
  const others =
    view.others === undefined || view.others.actors.length === 0
      ? ''
      : `<section class="others"><h3>${escapeHtml(view.others.heading)}</h3><ul>${view.others.actors
          .map((actor) => `<li>${links.link(`${actorSvg(actor.intention)}<span>${escapeHtml(actor.name.text)}</span>`, actor.name.link)}<span class="kind">${escapeHtml(actor.kind)}</span></li>`)
          .join('')}</ul></section>`;
  return actors + others;
}

function renderActor(actor: ActorSection, links: ViewLinks): string {
  const declaration = 'warning' in actor.declaration ? `<p class="warning">${escapeHtml(actor.declaration.warning)}</p>` : `<p class="class-name">${links.text(actor.declaration)}</p>`;
  const groups = actor.groups
    .map((group) => `${group.heading === undefined ? '' : `<h3 class="domain">${escapeHtml(group.heading)}</h3>`}${group.useCases.map((useCase) => renderUseCase(useCase, links)).join('')}`)
    .join('');
  return (
    `<section class="actor"><div class="actor-head"><h2 title="${escapeHtml(actor.name)}">${actorSvg(actor.intention)}<span>${escapeHtml(actor.name)}</span></h2><span class="kind">${escapeHtml(actor.kind)}</span></div>` +
    `${declaration}<p class="summary">${escapeHtml(actor.summary)}</p>${groups}</section>`
  );
}

function renderUseCase(useCase: ActorUseCase, links: ViewLinks): string {
  const tone = useCase.badge.intention === undefined ? '' : ` ${useCase.badge.intention}`;
  const implementedBy = `<p class="impl">${escapeHtml(useCase.implementedBy.text)} ${links.text(useCase.implementedBy.name)}</p>`;
  const routes = useCase.routes.length === 0 ? '' : `<p class="impl">${useCase.routes.map((route) => `<code>${escapeHtml(route)}</code>`).join(' · ')}</p>`;
  const scenarios =
    useCase.features.length === 0
      ? `<p class="no-evidence">${escapeHtml(useCase.noScenario ?? '')}</p>`
      : useCase.features.map(({ feature, scenarios: played }) => `<p class="feature">${links.text(feature)}</p><ul>${played.map((scenario) => `<li>${links.text(scenario)}</li>`).join('')}</ul>`).join('');
  return (
    `<details class="action"><summary><span class="action-title">${escapeHtml(useCase.title)}</span> <span class="badge${tone}">${escapeHtml(useCase.badge.text)}</span></summary>` +
    `<div class="action-body">${implementedBy}${routes}${scenarios}</div></details>`
  );
}
