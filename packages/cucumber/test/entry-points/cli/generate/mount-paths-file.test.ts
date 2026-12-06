import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MountPathError } from '../../../../src/authoring/planning/mount-path';
import { MountPointsFileError } from '../../../../src/entry-points/cli/generate/mount-paths-file';
import { planMountPaths } from '../../../../src/entry-points/cli/generate/mount-paths-file';

function projectWith(configuration?: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mount-paths-'));
  if (configuration !== undefined) fs.writeFileSync(path.join(root, 'semantic-cucumber.json'), configuration);
  return root;
}

describe('the paths of the APIs written into semantic-cucumber.json', () => {
  it('start the file when the project has none, one API a line', () => {
    const root = projectWith();

    expect(planMountPaths(root, { catalog: '/api/catalog', payments: '/api/payments' })).toEqual({
      file: path.join(root, 'semantic-cucumber.json'),
      created: true,
      content: [
        '{',
        '  "mocks": {',
        '    "mountPoints": {',
        '      "catalog": { "at": "/api/catalog" },',
        '      "payments": { "at": "/api/payments" }',
        '    }',
        '  }',
        '}',
        '',
      ].join('\n'),
    });
  });

  it('join a file that has other keys, which stay as they are', () => {
    const root = projectWith('{\n    "locale": "fr",\n    "domainTags": { "orders": ["@orders"] }\n}\n');

    const written = planMountPaths(root, { catalog: '/api/catalog' });

    expect(written?.created).toBe(false);
    expect(written?.content).toBe(
      [
        '{',
        '    "locale": "fr",',
        '    "domainTags": { "orders": ["@orders"] },',
        '    "mocks": {',
        '        "mountPoints": {',
        '            "catalog": { "at": "/api/catalog" }',
        '        }',
        '    }',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('join the mount points already there, whatever they hold', () => {
    const root = projectWith(
      '{\n  "mocks": {\n    "mountPoints": {\n      "payments": { "at": "/payments", "seenByApp": "http://wiremock:8080/payments" }\n    }\n  }\n}\n',
    );

    expect(JSON.parse(planMountPaths(root, { catalog: '/api/catalog' })?.content ?? '')).toEqual({
      mocks: { mountPoints: { payments: { at: '/payments', seenByApp: 'http://wiremock:8080/payments' }, catalog: { at: '/api/catalog' } } },
    });
  });

  it('join mocks that have no mount point yet', () => {
    const root = projectWith('{\n  "mocks": { "server": "http://localhost:9090" }\n}\n');

    expect(JSON.parse(planMountPaths(root, { catalog: '/api/catalog' })?.content ?? '')).toEqual({
      mocks: { server: 'http://localhost:9090', mountPoints: { catalog: { at: '/api/catalog' } } },
    });
  });

  it('change nothing when the file already gives the API that path', () => {
    const root = projectWith('{\n  "mocks": {\n    "mountPoints": {\n      "catalog": { "at": "/api/catalog" }\n    }\n  }\n}\n');

    expect(planMountPaths(root, { catalog: 'api/catalog/' })).toBeUndefined();
  });

  it('are refused when the file gives the API another path, which only the person may change', () => {
    const root = projectWith('{\n  "mocks": {\n    "mountPoints": {\n      "catalog": { "at": "/catalog" }\n    }\n  }\n}\n');

    expect(() => planMountPaths(root, { catalog: '/api/catalog' })).toThrow(MountPathError);
  });

  it('are refused when they hold the path of an API the file already has', () => {
    const root = projectWith('{\n  "mocks": {\n    "mountPoints": {\n      "shop": { "at": "/api" }\n    }\n  }\n}\n');

    expect(() => planMountPaths(root, { catalog: '/api/catalog' })).toThrow(MountPathError);
  });

  it('write nothing for a path that is a slash alone, which means none', () => {
    expect(planMountPaths(projectWith(), { catalog: '/' })).toBeUndefined();
  });

  // JSON.parse keeps the last of two keys: appending a second "mocks" would pass the check and hide the first.
  it('are refused when mocks or its mount points are not an object', () => {
    for (const configuration of ['{ "mocks": "none" }', '{ "mocks": [] }', '{ "mocks": { "mountPoints": null } }']) {
      expect(() => planMountPaths(projectWith(configuration), { catalog: '/api/catalog' })).toThrow(MountPointsFileError);
    }
  });

  it('keep the line endings of a file written with CRLF', () => {
    const written = planMountPaths(projectWith('{\r\n  "locale": "fr"\r\n}\r\n'), { catalog: '/api/catalog' });

    expect(written?.content.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('are refused, the file left whole, when it is not JSON', () => {
    const root = projectWith('{ "locale": ');

    expect(() => planMountPaths(root, { catalog: '/api/catalog' })).toThrow(MountPointsFileError);
  });

  it('read nothing, a file that is not JSON included, when there is no path to write', () => {
    expect(planMountPaths(projectWith('{ "locale": '), { catalog: '' })).toBeUndefined();
  });
});
