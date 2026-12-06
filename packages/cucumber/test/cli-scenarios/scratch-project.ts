import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRATCH_ROOT = path.join(HERE, '..', '.cli-scenarios');
const WORKSPACE_NODE_MODULES = path.resolve(HERE, '..', '..', '..', '..', 'node_modules');

export type ProjectFiles = Readonly<Record<string, string>>;

export type InstalledPackages = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export class ScratchProject {
  private constructor(
    readonly root: string,
    readonly home: string,
  ) {}

  static create(name: string, files: ProjectFiles, installed?: InstalledPackages): ScratchProject {
    fs.mkdirSync(SCRATCH_ROOT, { recursive: true });
    const folder = fs.mkdtempSync(path.join(SCRATCH_ROOT, `${name}-`));
    const project = new ScratchProject(path.join(folder, 'project'), path.join(folder, 'home'));
    fs.mkdirSync(project.root);
    fs.mkdirSync(project.home);
    for (const [relative, content] of Object.entries(files)) project.write(relative, content);
    if (installed === undefined) {
      // A user's project has its own node_modules, which commands such as `node node_modules/<package>/bin/…` name.
      fs.symlinkSync(WORKSPACE_NODE_MODULES, path.join(project.root, 'node_modules'), 'junction');
    } else {
      // Packages of its own, the others resolved from the workspace above it, as Node climbs the folders.
      for (const [packageName, manifest] of Object.entries(installed)) {
        project.write(`node_modules/${packageName}/package.json`, JSON.stringify({ name: packageName, version: '1.0.0', ...manifest }));
      }
    }
    return project;
  }

  write(relative: string, content: string): void {
    const full = path.join(this.root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }

  read(relative: string): string {
    return fs.readFileSync(path.join(this.root, relative), 'utf8');
  }

  has(relative: string): boolean {
    return fs.existsSync(path.join(this.root, relative));
  }

  contents(): Map<string, string> {
    const files = new Map<string, string>();
    const visit = (folder: string): void => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isSymbolicLink() || entry.name === 'node_modules') continue;
        if (entry.isDirectory()) visit(full);
        else files.set(path.relative(this.root, full).split(path.sep).join('/'), fs.readFileSync(full, 'utf8'));
      }
    };
    visit(this.root);
    return files;
  }

  remove(): void {
    fs.rmSync(path.dirname(this.root), { recursive: true, force: true });
  }
}
