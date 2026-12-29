import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { withServiceOverHttp } from './otel-project';

const templateInit = fs.readFileSync(path.join(import.meta.dirname, 'template/test/integration/semantics/init.ts'), 'utf8');

describe('the init.ts of an otel cell', () => {
  it('calls the service over HTTP instead of hosting it in the suite', () => {
    const source = withServiceOverHttp(templateInit);

    expect(source).toContain("back({ baseUrl: 'http://localhost:4710', extraEngines: [sqlite] }).withDatabase({ url: databaseUrl })");
    expect(source).not.toContain('new Library(');
  });

  it('refuses an init.ts that no longer builds its infra the way it expects', () => {
    expect(() => withServiceOverHttp("const infra = back({ baseUrl: 'x' });")).toThrow('no longer builds its infra');
  });
});
