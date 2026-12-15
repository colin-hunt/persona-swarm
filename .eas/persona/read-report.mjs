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

const file = process.argv[2];
const report = file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
if (!report.trim()) {
  setOutput('outcome', 'no-report');
  setOutput('finding', 'The agent uploaded no report. Its job log shows why.');
  setOutput('session_link', 'none');
  process.exit(0);
}

process.stdout.write(report.endsWith('\n') ? report : `${report}\n`);
setOutput('outcome', readOutcome(report));
setOutput('finding', tableCell(readValue(report, 'finding')) || 'The report has no finding line.');
setOutput('session_link', sessionLink(readValue(report, 'session')));

function readValue(text, key) {
  const line = text.split('\n').find((l) => l.startsWith(`${key}:`));
  return line ? line.slice(key.length + 1).trim().replace(/^"|"$/g, '') : '';
}

function readOutcome(text) {
  const outcome = readValue(text, 'outcome');
  return OUTCOMES.includes(outcome) ? outcome : 'no-outcome';
}

function sessionLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.hostname === 'expo.dev') return `[Session](${url.href})`;
  } catch {}
  return 'none';
}

function tableCell(text) {
  return text.replace(/[\r\n]+/g, ' ').replaceAll('|', '\\|').slice(0, 300);
}

function setOutput(name, value) {
  execFileSync('set-output', [name, value], { stdio: 'inherit' });
}
