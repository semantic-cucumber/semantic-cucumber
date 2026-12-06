import type { Layer } from './layer-rules';

export const MAX_FILES_SIDE_BY_SIDE = 15;

export const LAYERS: readonly Layer[] = [
  { name: 'i18n', folders: ['i18n'], mayImport: [] },
  { name: 'support', folders: ['support'], mayImport: ['i18n'] },
  { name: 'configuration', folders: ['configuration'], mayImport: ['support', 'i18n'] },
  { name: 'vocabulary', folders: ['vocabulary'], mayImport: ['support', 'i18n'] },
  { name: 'analysis', folders: ['analysis'], mayImport: ['vocabulary', 'support', 'i18n'] },
  { name: 'model', folders: ['model'], mayImport: ['analysis', 'configuration', 'vocabulary', 'support', 'i18n'] },
  { name: 'runtime', folders: ['runtime'], mayImport: ['model', 'vocabulary', 'configuration', 'support', 'i18n'] },
  { name: 'workspace', folders: ['workspace'], mayImport: ['model', 'analysis', 'configuration', 'vocabulary', 'support', 'i18n'] },
  { name: 'report', folders: ['report'], mayImport: ['workspace', 'model', 'analysis', 'configuration', 'vocabulary', 'support', 'i18n'] },
  { name: 'authoring', folders: ['authoring'], mayImport: ['workspace', 'runtime', 'model', 'analysis', 'configuration', 'vocabulary', 'support', 'i18n'] },
  {
    name: 'entry points',
    folders: ['index.ts', 'entry-points'],
    mayImport: ['authoring', 'report', 'workspace', 'runtime', 'model', 'analysis', 'configuration', 'vocabulary', 'support', 'i18n'],
  },
];
