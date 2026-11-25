import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Unofficial: these GraphQL fields are what the Expo dashboard uses and can change without notice.
function authHeaders() {
  if (process.env.EXPO_TOKEN) return { authorization: `Bearer ${process.env.EXPO_TOKEN}` };
  try {
    const state = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.expo', 'state.json'), 'utf8'));
    if (state.auth?.sessionSecret) return { 'expo-session': state.auth.sessionSecret };
  } catch {}
  throw new Error('Not logged in to EAS: run `npx eas-cli@latest login` or set EXPO_TOKEN.');
}

export async function expoQuery(query, variables) {
  const response = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error(`Expo API returned HTTP ${response.status}.`);
  const json = await response.json();
  if (json.errors?.length) throw new Error(`Expo API: ${json.errors[0].message}`);
  if (!json.data) throw new Error('Expo API returned no data.');
  return json.data;
}

export function runCli(main) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
