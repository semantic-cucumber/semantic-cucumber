import path from 'node:path';
import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import type { MessageKey, Translate } from '../../../i18n';
import { declarationFile } from '../../../authoring/planning/plan';
import type { GenerationRequest, InitSetup } from '../../../authoring/planning/request';
import { REFUSAL_PAGES } from '../../../vocabulary/page-access';
import type { ProjectIdentity } from './project-identity';

export interface PlannedSuite {
  readonly identity: ProjectIdentity;
  readonly setup: InitSetup;
  readonly declarations: readonly GenerationRequest[];
  readonly paths: Readonly<Record<string, string>>;
  readonly domains: readonly string[];
  readonly semanticsDir: string;
  readonly testsRoot: string;
}

/**
 * What will be written, each with the file it becomes, read before anything is: a typo is cheaper
 * here than on disk. Grouped by nature, the infra, then the actors, then what the domains hold.
 */
export function recap({ identity, setup, declarations, paths, domains, semanticsDir, testsRoot }: PlannedSuite, translate: Translate<MessageKey>): string {
  const infra = [
    setup.infra,
    ...(setup.databases ?? []).map((database) => (database.store === 'mongo' ? 'MongoDB' : database.engine === 'postgres' ? 'PostgreSQL' : 'MySQL')),
    ...(setup.kafka === true ? ['Kafka'] : []),
    ...(setup.rabbitmq === true ? ['RabbitMQ'] : []),
    ...(setup.redis === true ? ['Redis'] : []),
    ...(setup.api === undefined ? [] : [translate(`wizard.recap.api.${setup.api}` as MessageKey)]),
  ].join(', ');
  const relative = (file: string) => path.relative(testsRoot, file);
  const blocks: (readonly [string, string])[][] = [
    [[translate('init.recap.project', { name: identity.name, id: identity.id }), CONFIGURATION_FILE] as const],
    [[translate('wizard.recap.infra', { infra }), relative(path.join(semanticsDir, 'init.ts'))] as const],
    declarations.filter((declaration) => declaration.kind === 'actor').map((declaration) => line(declaration)),
    declarations.filter((declaration) => declaration.kind !== 'actor').map((declaration) => line(declaration)),
    // Beside the project, where check and the run read it, and not in the suite.
    Object.entries(paths).map(([api, mountPath]) => [translate('wizard.recap.mountPath', { api, address: mocksAddress(setup, translate), path: mountPath }), CONFIGURATION_FILE] as const),
    domains.map((domain) => [translate('wizard.recap.domain', { domain }), featureFolder(domain)] as const),
  ].filter((block) => block.length > 0);
  function line(declaration: GenerationRequest): readonly [string, string] {
    return [describeDeclaration(declaration, translate), relative(declarationFile(declaration, semanticsDir))];
  }

  const width = Math.max(...blocks.flat().map(([description]) => description.length));
  const rendered = blocks.map((block) => block.map(([description, file]) => `  ${description.padEnd(width)}   (${file})`).join('\n'));
  return [translate('wizard.recap.title'), ...rendered].join('\n\n');
}

function describeDeclaration(declaration: GenerationRequest, translate: Translate<MessageKey>): string {
  const domain = 'domain' in declaration && declaration.domain !== undefined ? ` · ${declaration.domain}` : '';
  switch (declaration.kind) {
    case 'actor':
      return translate('wizard.recap.actor', { name: declaration.name, kind: declaration.actorKind });
    case 'view':
      return `${translate(viewColumn(declaration))} ${declaration.view}${domain}`;
    case 'system':
      return `${translate('wizard.column.http')} ${declaration.name}${domain}`;
    case 'page': {
      const refusal = REFUSAL_PAGES.find((candidate) => candidate.role === declaration.role);
      if (refusal !== undefined) return translate('wizard.recap.refusalPage', { status: refusal.status, route: declaration.route });
      return `${translate('wizard.column.page')} ${declaration.name} (${declaration.route})`;
    }
    case 'table':
      return declaration.table;
  }
}

function viewColumn(declaration: { readonly store: string; readonly database?: string }): MessageKey {
  if (declaration.store === 'mongo') return 'wizard.column.mongo';
  return declaration.database === 'postgres' ? 'wizard.column.postgres' : 'wizard.column.mysql';
}

function mocksAddress(setup: InitSetup, translate: Translate<MessageKey>): string {
  return setup.api === undefined ? '' : translate(`wizard.mountPath.address.${setup.api}`);
}

/** The folder of a domain's scenarios, relative to the suite. */
export function featureFolder(domain: string): string {
  return `features/${domain}/`;
}
