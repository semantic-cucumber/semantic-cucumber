import path from 'node:path';
import { inModulePackage } from './module-package';
import { loadedTypeScript, type TypeScript } from './loaded-typescript';

/**
 * Whether a relative import written in this file must end in `.js`: an ES module that TypeScript resolves as Node does,
 * which finds no file without its extension.
 */
export function requiresJsExtension(fromFile: string): boolean {
  const folder = path.dirname(fromFile);
  if (!inModulePackage(folder)) return false;
  const typescript = loadedTypeScript();
  const configFile = typescript.findConfigFile(folder, typescript.sys.fileExists);
  if (configFile === undefined) return false;
  const { config } = typescript.readConfigFile(configFile, typescript.sys.readFile);
  // Only the options are read: listing the files of the project would walk it whole.
  const host = { ...typescript.sys, readDirectory: () => [] };
  const { options } = typescript.parseJsonConfigFileContent(config, host, path.dirname(configFile));
  return resolvesAsNode(typescript, options);
}

function resolvesAsNode({ ModuleKind, ModuleResolutionKind }: TypeScript, { module, moduleResolution }: { readonly module?: number; readonly moduleResolution?: number }): boolean {
  const nodeModules = module !== undefined && module >= ModuleKind.Node16 && module <= ModuleKind.NodeNext;
  return nodeModules || moduleResolution === ModuleResolutionKind.Node16 || moduleResolution === ModuleResolutionKind.NodeNext;
}
