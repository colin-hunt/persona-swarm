#!/usr/bin/env node

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const EAS_JSON = 'eas.json';
const simulatorProfile = () => ({ environment: 'preview', ios: { simulator: true } });

export function mergeEasJson(json) {
  const changes = [];
  json.build ??= {};
  json.cli ??= {};
  if (!json.cli.appVersionSource) {
    json.cli.appVersionSource = 'local';
    changes.push('added cli.appVersionSource "local" (keeps versions in the app config)');
  }
  const existing = json.build['preview-simulator'];
  if (!existing) {
    json.build['preview-simulator'] = simulatorProfile();
    changes.push('added build profile preview-simulator');
  } else if (existing.ios?.simulator !== true) {
    throw new Error('preview-simulator exists but is not an iOS simulator build. Ask the human.');
  }
  return changes;
}

const writeJson = (json) => fs.writeFileSync(EAS_JSON, `${JSON.stringify(json, null, 2)}\n`);

function readEasJson() {
  try {
    return JSON.parse(fs.readFileSync(EAS_JSON, 'utf8'));
  } catch {
    throw new Error('eas.json is not plain JSON (comments?). Make the changes by hand, as SETUP.md step 5 says.');
  }
}

function main() {
  if (!fs.existsSync(EAS_JSON)) {
    writeJson({ cli: { appVersionSource: 'remote' }, build: { 'preview-simulator': simulatorProfile() } });
    console.log('created eas.json with cli.appVersionSource "remote" and preview-simulator');
    return;
  }
  const json = readEasJson();
  const changes = mergeEasJson(json);
  if (changes.length) writeJson(json);
  console.log(changes.length ? changes.join('\n') : 'eas.json already has everything');
  console.log(`profiles: ${Object.keys(json.build).join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
