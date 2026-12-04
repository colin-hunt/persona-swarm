#!/usr/bin/env node

// Runs one persona: start a simulator, let Claude Code use the app, report back.

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EAS = ['npx', '--yes', 'eas-cli@latest'];
const DEVICE = [...EAS, 'simulator:exec', 'npx', '--yes', 'agent-device@latest'];
const DEVICE_COMMAND = DEVICE.join(' ');
const LOG = 'agent-output/agent-log.jsonl';
const REPORT = 'agent-output/report.md';
const OUTCOMES = [
  'goal-achieved',
  'goal-achieved-with-friction',
  'abandoned',
  'wall',
  'blocked-by-defect',
  'blocked-by-environment',
  'inconclusive-timeout',
];
const PROMPT_LIMIT = 32_000;
const SIMULATOR_MINUTE_LIMIT = 40;
const ID = /^[a-z0-9][a-z0-9-]*$/;
// Text from the checklist samples that earlier versions shipped.
const OLD_SAMPLES = ['A checklist app for making lists', 'Make a checklist for errands', 'Tick off the first thing on a list'];

async function main() {
  // Inputs from the workflow and the EAS preview environment.
  const taskId = required('TASK');
  if (process.argv.includes('--check')) {
    loadAppAndTask(taskId);
    return;
  }
  const personaId = required('PERSONA');
  const buildId = required('BUILD_ID');
  const maxMinutes = readMaxMinutes();
  const runUrl = required('RUN_URL');
  const appId = required('APP_ID', 'The build or repack job gave no app_identifier.');
  required('CLAUDE_CODE_OAUTH_TOKEN', 'Add CLAUDE_CODE_OAUTH_TOKEN to the EAS preview environment as a secret.');
  fs.mkdirSync('agent-output/screens', { recursive: true });

  // 1. Build the instructions from the persona, the task and prompt.md.
  const prompt = buildPrompt({ personaId, taskId, buildId, maxMinutes }) + deviceSection();

  // 2. Start this persona's own cloud simulator with the app; always stop it afterwards,
  //    also when the job is cancelled.
  const session = startSimulator({ personaId, taskId, buildId, maxMinutes });
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      stopSimulator();
      process.exit(128 + os.constants.signals[signal]);
    });
  }
  let agentStatus;
  try {
    if (session.deviceRunSessionUrl) setOutput('session_link', `[Session](${session.deviceRunSessionUrl})`);
    setOutput('artifact_link', `[Artifact](${runUrl})`);
    runCommand(DEVICE, ['open', appId, '--platform', 'ios']);

    // 3. Run Claude Code headless.
    agentStatus = await runAgent(prompt, maxMinutes);
  } finally {
    stopSimulator();
  }

  // 4. Collect the result. No report (timeout or crash) becomes a short note instead.
  let reason = 'The report has no finding line.';
  if (!hasContent(REPORT)) {
    reason = noReportReason(agentStatus);
    fs.writeFileSync(REPORT, `**\`${personaId}\` · \`${taskId}\` — no report**\n\n${reason}\n`);
  }
  closeOpenCodeBlock(REPORT);
  const report = fs.readFileSync(REPORT, 'utf8');
  process.stdout.write(report);

  // Pass the one-line finding and the outcome to the Personas doc.
  setOutput('finding', readFinding(report) || reason);
  setOutput('outcome', readOutcome(report));
}

// ---- Step 1: the prompt -------------------------------------------------------

const BEHAVIOUR = {
  tech_literacy: {
    low: 'You do not guess. You tap only what plainly says what it does. An unexpected screen means you broke something. You do not go back to recover, and you do not retry an error.',
    medium: 'When blocked, you try one alternative. You use back and the tab bar to recover. You put up with one screen you do not understand.',
    high: 'You probe systematically, look for settings, recognise conventions from other apps, and recover from most dead ends.',
  },
  reading: {
    skips: 'You dismiss onboarding, dialogs and permission explanations without reading them. You act on icons and position.',
    skims: 'You read headings and button labels only, never body text.',
    reads: 'You read everything on the screen before you tap.',
  },
};

const NAMES_RULE =
  'You find controls only by their accessibility name. Before each tap, find the control by the name you expect in the element list. A control is usable only if its name says what it does. A control without a name does not exist for you, whatever the screenshot shows: never tap it by coordinates, and record it as `hidden`.';

function buildPrompt({ personaId, taskId, buildId, maxMinutes }) {
  const persona = loadYaml('personas', personaId);
  const { app, task } = loadAppAndTask(taskId);

  const account = { username: process.env.PERSONA_TEST_USERNAME, password: process.env.PERSONA_TEST_PASSWORD };
  if (task.start === 'signed-in' && !(account.username && account.password)) {
    fail(`tasks/${taskId}.yaml: a signed-in task needs PERSONA_TEST_USERNAME and PERSONA_TEST_PASSWORD in the EAS preview environment.`);
  }
  const runInfo = { buildId, maxMinutes, commit: process.env.GIT_COMMIT || 'unknown' };
  const instructions = fs.readFileSync(path.join(ROOT, '.eas', 'persona', 'prompt.md'), 'utf8');

  const sections = [
    instructions.trim(),
    runSection({ personaId, persona, taskId, task, runInfo }),
    task.start === 'signed-in' && signInSection(account),
    whoYouAreSection(persona, task, app),
    persona.believes.length && `### What you assume, rightly or wrongly\n\n${bullets(persona.believes)}`,
    behaviourSection(persona),
    persona.perceives === 'names' && `### How you perceive\n\n${NAMES_RULE}`,
    `### Your budget\n\nAt most ${persona.patience.actions} actions. Give up after ${persona.patience.dead_ends} actions in a row that make no progress: say that you are giving up, and stop.`,
  ];
  const prompt = sections.filter(Boolean).join('\n\n') + '\n';
  if (prompt.length > PROMPT_LIMIT) fail(`The prompt is ${prompt.length} characters; the limit is ${PROMPT_LIMIT}.`);
  return prompt;
}

function runSection({ personaId, persona, taskId, task, runInfo }) {
  const driveMinutes = Math.min(Math.max(runInfo.maxMinutes - 10, 5), runInfo.maxMinutes - 0.5);
  return `## Run

- persona: \`${personaId}\`
- label: ${persona.label.trim()}
- task: \`${taskId}\`
- commit: \`${runInfo.commit}\`
- build: \`${runInfo.buildId}\`
- Time limit: stop driving ${driveMinutes} minutes after you start.
- Judge whether the goal is reached by this, which the person does not know: ${task.done_when.trim()}`;
}

function signInSection(account) {
  return `## Sign in before the drive

This task starts signed in. Once the app is on screen, sign in as yourself, the
test harness, not as the person: username \`${account.username}\`, password
\`${account.password}\`. This is setup. It does not count against the
budget, the "never" list does not apply to it, and its friction is not a
finding. If you cannot sign in within 15 actions, the outcome is
\`blocked-by-environment\`. Then start the drive as the person, from the
screen you are on.`;
}

function whoYouAreSection(persona, task, app) {
  const knowledge = persona.knowledge_level === 'blind' ? ['Nothing. You have never opened it.'] : [app.purpose.trim()];
  if (persona.knowledge_level === 'expert') knowledge.push(app.vocabulary.trim());
  if (persona.knows.length) knowledge.push(`You also know:\n\n${bullets(persona.knows)}`);
  return `## Who you are

${persona.label.trim()}. ${persona.voice.trim()}

### What you came to do

${task.goal.trim()}

### What you know about this app

${knowledge.join('\n\n')}`;
}

function behaviourSection(persona) {
  const lines = [BEHAVIOUR.tech_literacy[persona.tech_literacy], BEHAVIOUR.reading[persona.reading]];
  if (persona.never.length) lines.push(`You will not do these, even if it means failing: ${persona.never.join('; ')}.`);
  lines.push(...(persona.device_context ?? []));
  return `### How you behave\n\n${bullets(lines)}`;
}

// Tell the agent how to drive the device and where to write its report.
function deviceSection() {
  return `
## Device

The app is open on the simulator, and the folder agent-output/screens/
exists. Run every shell command alone, never joined with ;, && or |. Run each
device command as \`${DEVICE_COMMAND} <command>\`:

- \`screenshot agent-output/screens/<step>.png\`, then read that file: see the
  screen.
- \`snapshot -i\`: list the elements on screen, with references such as @e2.
  References change on each screen, so list them again after each action.
- \`press @e2\`: tap. \`fill @e4 "text"\`: type into a field.
  \`scroll down\` or \`scroll up\`: scroll. \`back\`: go back.

Run \`date\` when you start and every few actions, to keep to the time limit.
If a device command is denied or fails twice in a row, the outcome is
\`blocked-by-environment\`.

Write the report and the record to ${REPORT} with your Write tool. That file
is the run's result.
`;
}

// The app's own description and task, which the setting-up agent writes (SETUP.md step 3).
function loadAppAndTask(taskId) {
  const appFile = 'personas/_app.yaml';
  const taskFile = `tasks/${taskId}.yaml`;
  if (!ID.test(taskId)) fail(`${taskFile}: the id must be lowercase letters, digits and dashes.`);
  for (const file of [appFile, 'tasks/main.yaml', taskFile]) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) fail(`${file} is missing. ${WRITE_IT}`);
    const text = fs.readFileSync(full, 'utf8');
    if (OLD_SAMPLES.some((sample) => text.includes(sample))) fail(`${file} is the old checklist sample. ${WRITE_IT}`);
  }
  const app = readYaml(path.join(ROOT, appFile));
  const task = loadYaml('tasks', taskId);
  requireText(appFile, app, ['purpose', 'vocabulary']);
  requireText(taskFile, task, ['label', 'goal', 'done_when']);
  if (!['fresh', 'signed-in'].includes(task.start)) fail(`${taskFile}: start must be fresh or signed-in.`);
  return { app, task };
}

const WRITE_IT = "Write it from your app's code and screens, as step 3 of SETUP.md says.";

function requireText(file, data, keys) {
  for (const key of keys) {
    if (typeof data?.[key] !== 'string' || !data[key].trim()) fail(`${file}: ${key} must be set. See ${path.dirname(file)}/_SCHEMA.md.`);
  }
}

const bullets = (items) => items.map((s) => `- ${s.trim()}`).join('\n');

function loadYaml(dir, id) {
  const file = `${dir}/${id}.yaml`;
  if (!ID.test(id)) fail(`${file}: the id must be lowercase letters, digits and dashes.`);
  if (!fs.existsSync(path.join(ROOT, file))) fail(`${file}: no such file.`);
  return readYaml(path.join(ROOT, file));
}

function readYaml(file) {
  return JSON.parse(execFileSync('npx', ['--yes', 'js-yaml@4.3.2', file], { encoding: 'utf8' }));
}

// ---- Step 2: the simulator ----------------------------------------------------

function startSimulator({ personaId, taskId, buildId, maxMinutes }) {
  const json = runCommand(EAS, [
    'simulator:start', '--platform', 'ios', '--type', 'agent-device', '--non-interactive',
    '--build-id', buildId, '--name', `Persona ${personaId}, task ${taskId}`, '--tag', 'persona-swarm',
    '--max-duration-minutes', String(maxMinutes), '--max-idle-time-minutes', '10', '--json',
  ]);
  try {
    return JSON.parse(json) ?? {};
  } catch {
    return {};
  }
}

function stopSimulator() {
  spawnSync(EAS[0], [...EAS.slice(1), 'simulator:stop', '--non-interactive'], { stdio: 'ignore' });
}

// ---- Step 3: the agent --------------------------------------------------------

// The agent may only read, run `date` and device commands, and write in agent-output/.
// It never sees the job's EXPO_TOKEN. `timeout` stops it 30 seconds before the
// simulator's own limit, and kills it 30 seconds after that if it is still running.
// Returns the exit code, as a shell would: 124 means `timeout` stopped it.
function runAgent(prompt, maxMinutes) {
  const agentEnv = { ...process.env };
  delete agentEnv.EXPO_TOKEN;
  const log = fs.openSync(LOG, 'w');
  const agent = spawn(
    'timeout',
    [
      '-k', '30s', `${maxMinutes * 60 - 30}s`,
      'npx', '--yes', '@anthropic-ai/claude-code@latest', '-p', 'Do the task that standard input describes.',
      '--allowedTools', `Read,Edit(./agent-output/**),Bash(date),Bash(date *),Bash(${DEVICE_COMMAND} *)`,
      '--permission-mode', 'dontAsk', '--max-turns', '200',
      '--output-format', 'stream-json', '--verbose',
    ],
    { stdio: ['pipe', log, 'inherit'], env: agentEnv },
  );
  agent.stdin.end(prompt);
  return new Promise((resolve) => {
    agent.on('error', () => resolve(127));
    agent.on('close', (code, signal) => {
      fs.closeSync(log);
      resolve(code ?? 128 + os.constants.signals[signal]);
    });
  });
}

// ---- Step 4: the result -------------------------------------------------------

function noReportReason(agentStatus) {
  if (agentStatus === 124) return 'The agent ran out of time before it wrote a report.';
  const log = fs.readFileSync(LOG, 'utf8');
  const lastSubtype = [...log.matchAll(/"subtype":"([a-z_]*)"/g)].at(-1)?.[1] ?? '';
  return `The agent ended (exit ${agentStatus}) without writing a report. Its result: ${lastSubtype}.`;
}

// Close a code block the agent left open, so the doc renders.
function closeOpenCodeBlock(file) {
  const text = fs.readFileSync(file, 'utf8');
  const fences = text.split('\n').filter((line) => line.startsWith('```')).length;
  if (fences % 2 === 1) fs.appendFileSync(file, `${text.endsWith('\n') ? '' : '\n'}\`\`\`\n`);
}

// The first `finding:` line, without quotes, with pipes escaped for the doc's table.
function readFinding(report) {
  const line = report.split('\n').find((l) => l.startsWith('finding:'));
  if (!line) return '';
  return line
    .replace(/^finding:[ \t]*/, '')
    .replace(/^"|"$/g, '')
    .replaceAll('|', '\\|');
}

// The first `outcome:` line's value, if it is one of the outcomes prompt.md lists.
function readOutcome(report) {
  const line = report.split('\n').find((l) => l.startsWith('outcome:'));
  const outcome = line?.trim().split(/[ \t]+/)[1];
  return OUTCOMES.includes(outcome) ? outcome : 'no-outcome';
}

// ---- Helpers ------------------------------------------------------------------

function required(name, message = `${name} must be set.`) {
  const value = process.env[name];
  if (!value) fail(message);
  return value;
}

function readMaxMinutes() {
  const minutes = Number(required('MAX_MINUTES'));
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > SIMULATOR_MINUTE_LIMIT) {
    fail(`MAX_MINUTES must be a whole number from 1 to ${SIMULATOR_MINUTE_LIMIT}.`);
  }
  return minutes;
}

// Runs a command, fails the step if it fails, and returns its standard output.
function runCommand([command, ...baseArgs], args) {
  return execFileSync(command, [...baseArgs, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

function hasContent(file) {
  return fs.existsSync(file) && fs.statSync(file).size > 0;
}

function setOutput(name, value) {
  execFileSync('set-output', [name, value], { stdio: 'inherit' });
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

await main();
