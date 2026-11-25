#!/usr/bin/env node

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PROFILE = { environment: 'preview', ios: { simulator: true } };

export function mergeEasJson(json) {
  const changes = [];
  json.build ??= {};
  json.cli ??= {};
  if (!json.cli.appVersionSource) {
    json.cli.appVersionSource = 'local';
    changes.push('added cli.appVersionSource "local" (keeps versions in the app config)');
  }
  const existing = json.build['preview-simulator'];
  if (existing && existing.ios?.simulator !== true) {
    throw new Error('preview-simulator exists but is not an iOS simulator build. Ask the human.');
  }
  if (!existing) {
    json.build['preview-simulator'] = PROFILE;
    changes.push('added build profile preview-simulator');
  }
  return changes;
}

function main() {
  const file = 'eas.json';
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, `${JSON.stringify({ cli: { appVersionSource: 'remote' }, build: { 'preview-simulator': PROFILE } }, null, 2)}\n`);
    console.log('created eas.json with cli.appVersionSource "remote" and preview-simulator');
    return;
  }
  let json;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('eas.json is not plain JSON (comments?). Make the changes by hand, as SETUP.md step 5 says.');
  }
  const changes = mergeEasJson(json);
  if (changes.length) fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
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
