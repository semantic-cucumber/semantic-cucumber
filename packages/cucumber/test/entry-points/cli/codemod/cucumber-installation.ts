import fs from 'node:fs';
import path from 'node:path';

export const CUCUMBER_DECLARATION = `export declare const Given: IDefineStep;
export declare const When: IDefineStep;
export declare const Then: IDefineStep;
export declare const setWorldConstructor: (fn: any) => void;
export { default as DataTable } from './models/data_table';
export { default as World, IWorld, IWorldOptions, } from './support_code_library_builder/world';
`;

/** A project with a `@cucumber/cucumber` installed, reduced to its type declaration. */
export function projectWithCucumber(root: string, files: Record<string, string> = {}): void {
  const cucumber = path.join(root, 'node_modules/@cucumber/cucumber');
  fs.mkdirSync(path.join(cucumber, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(cucumber, 'package.json'), JSON.stringify({ exports: { '.': { types: './lib/index.d.ts' } } }));
  fs.writeFileSync(path.join(cucumber, 'lib/index.d.ts'), CUCUMBER_DECLARATION);
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
}
