#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QUERY = `query($id: ID!) { workflowRuns { byId(workflowRunId: $id) { status jobs { key status childWorkflowRun { jobs { key status turtleJobRun { logFileUrls } } } } } } }`;

export function runIdFrom(arg) {
  const match = String(arg ?? '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?!.*[0-9a-f]{8}-)/i);
  return match?.[0];
}

export function reportFromLog(text) {
  const messages = text.split('\n').flatMap((line) => {
    try {
      const entry = JSON.parse(line);
      return typeof entry.msg === 'string' ? [entry.msg] : [];
    } catch {
      return [];
    }
  });
  const report = messages.filter((m) => m.includes('persona_report:')).at(-1);
  if (!report) return null;
  return { outcome: report.match(/^outcome: *(\S+)/m)?.[1] ?? 'unknown', text: report };
}

function authHeaders() {
  if (process.env.EXPO_TOKEN) return { authorization: `Bearer ${process.env.EXPO_TOKEN}` };
  const state = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.expo', 'state.json'), 'utf8'));
  return { 'expo-session': state.auth.sessionSecret };
}

async function main() {
  const id = runIdFrom(process.argv[2]);
  if (!id) {
    console.error('Usage: node .eas/persona/reports.mjs <workflow run URL or ID> [--full]');
    process.exit(1);
  }
  const response = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ query: QUERY, variables: { id } }),
  });
  const json = await response.json();
  if (json.errors) throw new Error(json.errors[0].message);
  const run = json.data.workflowRuns.byId;
  console.log(`run ${id}: ${run.status}`);
  for (const job of run.jobs.filter((j) => j.key.startsWith('persona_'))) {
    const drive = job.childWorkflowRun?.jobs.find((j) => j.key === 'drive');
    let report = null;
    for (const url of drive?.turtleJobRun?.logFileUrls ?? []) {
      report = reportFromLog(await (await fetch(url)).text()) ?? report;
    }
    console.log(`${job.key}: job ${job.status}, outcome ${report?.outcome ?? 'no report yet'}`);
    if (report && process.argv.includes('--full')) console.log(`\n${report.text}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
