import fs from 'node:fs';
import path from 'node:path';

export function projectFolder(root: string, name: string): string {
  const project = path.join(root, name);
  fs.mkdirSync(path.join(project, 'features'), { recursive: true });
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name }));
  fs.writeFileSync(path.join(project, 'features', 'a.feature'), `Feature: ${name}\n\n  Scenario: In ${name}\n    Given a step\n`);
  return project;
}
