#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const OUTCOMES = [
  'goal-achieved',
  'goal-achieved-with-friction',
  'abandoned',
  'wall',
  'blocked-by-defect',
  'blocked-by-environment',
  'inconclusive-timeout',
];
const SESSION_URL = /^https:\/\/expo\.dev\/accounts\/[\w-]+\/projects\/[\w-]+\/simulator-sessions\/[\w-]+$/;

const file = process.argv[2];
const report = file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
if (!report.trim()) {
  setOutput('outcome', 'no-report');
  setOutput('finding', 'The agent uploaded no report. Its job log shows why.');
  setOutput('session_link', 'none');
  process.exit(0);
}

process.stdout.write(report.endsWith('\n') ? report : `${report}\n`);
const record = readRecord(report);
setOutput('outcome', readOutcome(record));
setOutput('finding', tableCell(readValue(record, 'finding')) || 'The report has no finding line.');
setOutput('session_link', sessionLink(readValue(report.split('\n').reverse().join('\n'), 'session')));

// The yaml block that starts with `persona_report:`, which prompt.md asks for.
function readRecord(text) {
  const blocks = [...text.matchAll(/^```yaml\n(persona_report:[\s\S]*?)^```/gm)];
  return blocks.at(-1)?.[1] ?? '';
}

function readValue(text, key) {
  const line = text.split('\n').find((l) => l.startsWith(`${key}:`));
  return line ? line.slice(key.length + 1).trim().replace(/^"|"$/g, '') : '';
}

function readOutcome(text) {
  const outcome = readValue(text, 'outcome');
  return OUTCOMES.includes(outcome) ? outcome : 'no-outcome';
}

function sessionLink(value) {
  return SESSION_URL.test(value) ? `[Session](${value})` : 'none';
}

// Plain text in a table cell: no links, images, HTML or formatting from the agent.
function tableCell(text) {
  return text
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 300)
    .replace(/[\\`*_[\]()<>!|#~]/g, '\\$&');
}

function setOutput(name, value) {
  execFileSync('set-output', [name, value], { stdio: 'inherit' });
}
