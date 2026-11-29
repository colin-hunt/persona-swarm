#!/usr/bin/env node

import { fileURLToPath } from 'node:url';
import { expoQuery, runCli } from './expo-api.mjs';

const CONNECTIONS_QUERY = 'query($name: String!) { account { byName(accountName: $name) { agentProviderConnections { provider status expiresAt } } } }';

export function claudeConnected(connections, now = new Date()) {
  return connections.some(
    (c) => c.provider === 'ANTHROPIC' && c.status === 'VALID' && (!c.expiresAt || new Date(c.expiresAt) > now),
  );
}

async function main() {
  const account = process.argv[2];
  if (!account) throw new Error('Usage: node .eas/persona/check-claude.mjs <account>');
  const data = await expoQuery(CONNECTIONS_QUERY, { name: account });
  const connections = data.account.byName?.agentProviderConnections;
  if (!connections) throw new Error(`Account "${account}" not found, or this login cannot read it.`);
  const claude = connections.filter((c) => c.provider === 'ANTHROPIC');
  console.log(JSON.stringify(claude));
  console.log(claudeConnected(claude) ? 'claude: connected' : 'claude: NOT connected');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) runCli(main);
