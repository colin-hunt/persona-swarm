#!/usr/bin/env node

import { fileURLToPath } from 'node:url';
import { expoQuery, runCli } from './expo-api.mjs';

const OUTCOMES = ['goal-achieved', 'goal-achieved-with-friction', 'abandoned', 'wall', 'blocked-by-defect', 'blocked-by-environment', 'inconclusive-timeout'];

const RUN_QUERY = `query($id: ID!) { workflowRuns { byId(workflowRunId: $id) { status jobs { key status childWorkflowRun { jobs { key status turtleJobRun { logFileUrls } } } } } } }`;

export function runIdFrom(arg) {
  return String(arg ?? '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)?.at(-1);
}

function logMessages(log) {
  return log.split('\n').flatMap((line) => {
    try {
      const { msg } = JSON.parse(line);
      return typeof msg === 'string' ? [msg] : [];
    } catch {
      return [];
    }
  });
}

export function reportFromLog(log) {
  const reports = logMessages(log).filter((text) => /^persona_report: 1\s*$/m.test(text));
  for (const text of reports.reverse()) {
    const outcome = text.match(/^outcome: *(\S+)\s*$/m)?.[1];
    if (OUTCOMES.includes(outcome)) return { outcome, text };
  }
  return null;
}

async function driveReport(personaJob) {
  const drive = personaJob.childWorkflowRun?.jobs.find((job) => job.key === 'drive');
  let report = null;
  for (const url of drive?.turtleJobRun?.logFileUrls ?? []) {
    const response = await fetch(url);
    if (response.ok) report = reportFromLog(await response.text()) ?? report;
  }
  return report;
}

async function main() {
  const id = runIdFrom(process.argv[2]);
  if (!id) throw new Error('Usage: node .eas/persona/reports.mjs <workflow run URL or ID> [--full]');
  const run = (await expoQuery(RUN_QUERY, { id })).workflowRuns.byId;
  if (!run) throw new Error(`Workflow run ${id} not found, or this login cannot read it.`);
  console.log(`run ${id}: ${run.status}`);
  for (const job of run.jobs.filter((j) => j.key.startsWith('persona_'))) {
    const report = await driveReport(job);
    console.log(`${job.key}: job ${job.status}, outcome ${report?.outcome ?? 'no report yet'}`);
    if (report && process.argv.includes('--full')) console.log(`\n${report.text}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) runCli(main);
