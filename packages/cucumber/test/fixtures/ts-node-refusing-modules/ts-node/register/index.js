// Stands in for ts-node's require hook: it refuses, as ts-node does, a TypeScript file of a "type": "module" package.
const fs = require('node:fs');
const path = require('node:path');

function inModulePackage(file) {
  for (let directory = path.dirname(file); ; directory = path.dirname(directory)) {
    const manifest = path.join(directory, 'package.json');
    if (fs.existsSync(manifest)) return JSON.parse(fs.readFileSync(manifest, 'utf8')).type === 'module';
    if (path.dirname(directory) === directory) return false;
  }
}

require.extensions['.ts'] = (module, filename) => {
  if (inModulePackage(filename)) {
    const error = new Error(`Must use import to load ES Module: ${filename}`);
    error.code = 'ERR_REQUIRE_ESM';
    throw error;
  }
  throw new Error(`This stand-in for ts-node compiles nothing: ${filename}`);
};
