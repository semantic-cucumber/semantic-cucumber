import type { Catalog } from '../../message';
import type { reportShell as reference } from '../en/report-shell';

export const reportShell: Catalog<keyof typeof reference> = {
  'report.documentTitle': 'Rapport Semantic Cucumber',
  'report.kind.execution': "Rapport d'exécution",
  'report.kind.analysis': "Rapport d'analyse",
  'locale.selector': 'Langue du rapport',
  'embed.noScenario': 'Ce rapport ne contient pas le scénario {scenario}.',
  'embed.noView': "Le scénario {scenario} n'a pas de vue {view} dans ce rapport.",
  'title.noRunYet': 'pas encore de run',
  'title.notServed': "Ce rapport est ouvert comme un fichier, sans le serveur de semantic-cucumber. Pour passer d'un projet à l'autre, ouvrez-le avec `semantic-cucumber report`.",
  'settings.open': 'Réglages',
  'settings.language': 'Langue',
  'settings.port': 'Port du rapport servi',
  'settings.save': 'Enregistrer',
  'settings.portSaved': 'Enregistré — pris en compte au prochain lancement.',
  'settings.file': 'Vos réglages : {file}',
  'settings.fileOnly': 'Ce rapport est un fichier : changez vos réglages avec semantic-cucumber config ({file}).',
  'presence.waiting': 'Serveur arrêté — en attente de son retour…',
  // night-review:start j17
  'served.noRight': 'Cette page est en lecture seule. Rouvrez-la avec semantic-cucumber report pour utiliser ses boutons.',
  'presence.reopen': 'De nouveaux résultats sont peut-être arrivés. Rouvrez cette page avec semantic-cucumber report pour les voir.',
  // night-review:end
  'address.notFound': 'Ce lien désigne {what}, absent de ce rapport : la vue la plus proche est affichée.',
  'tab.summary': 'Synthèse',
  'tab.useCases': 'Use cases',
  'tab.explorer': 'Explorer',
  'tab.rights': 'Droits',
  'tab.pages': 'Pages',
  'tab.elements': 'Éléments',
  'tab.scenarios': 'Scénarios',
};
