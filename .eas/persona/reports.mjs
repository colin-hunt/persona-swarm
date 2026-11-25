#!/usr/bin/env node

import { fileURLToPath } from 'node:url';
import { expoQuery, runCli } from './expo-api.mjs';

export const OUTCOMES = ['goal-achieved', 'goal-achieved-with-friction', 'abandoned', 'wall', 'blocked-by-defect', 'blocked-by-environment', 'inconclusive-timeout'];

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
  for (const text of messages.reverse()) {
    const outcome = text.match(/^outcome: *(\S+)\s*$/m)?.[1];
    if (/^persona_report: 1\s*$/m.test(text) && OUTCOMES.includes(outcome)) return { outcome, text };
  }
  return null;
}

async function main() {
  const id = runIdFrom(process.argv[2]);
  if (!id) {
    console.error('Usage: node .eas/persona/reports.mjs <workflow run URL or ID> [--full]');
    process.exit(1);
  }
  const run = (await expoQuery(QUERY, { id })).workflowRuns.byId;
  if (!run) throw new Error(`Workflow run ${id} not found, or this login cannot read it.`);
  console.log(`run ${id}: ${run.status}`);
  for (const job of run.jobs.filter((j) => j.key.startsWith('persona_'))) {
    const drive = job.childWorkflowRun?.jobs.find((j) => j.key === 'drive');
    let report = null;
    for (const url of drive?.turtleJobRun?.logFileUrls ?? []) {
      const log = await fetch(url);
      if (log.ok) report = reportFromLog(await log.text()) ?? report;
    }
    console.log(`${job.key}: job ${job.status}, outcome ${report?.outcome ?? 'no report yet'}`);
    if (report && process.argv.includes('--full')) console.log(`\n${report.text}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) runCli(main);
