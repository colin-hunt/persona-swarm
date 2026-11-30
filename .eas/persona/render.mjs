#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PROMPT_LIMIT = 32_000;
const SIMULATOR_MINUTE_LIMIT = 40;
const ID = /^[a-z0-9][a-z0-9-]*$/;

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
  'You find controls only by their accessibility name. Before each tap, use `automation_find_view` to find the control by the name you expect. A control is usable only if its name says what it does. A control without a name does not exist for you, whatever the screenshot shows: never tap it by coordinates, and record it as `hidden`.';

const bullets = (items) => items.map((s) => `- ${s.trim()}`).join('\n');

function runSection({ id, p, taskId, task, run }) {
  const driveMinutes = Math.min(Math.max(run.maxMinutes - 10, 5), run.maxMinutes - 0.5);
  return `## Run

- persona: \`${id}\`
- label: ${p.label.trim()}
- task: \`${taskId}\`
- commit: \`${run.commit}\`
- \`simulator_start\`: \`appId\` ${run.appId}, \`buildId\` ${run.buildId}, \`name\` "Persona ${id} ${taskId} at ${run.commit.slice(0, 7)}", \`maxDurationMinutes\` ${run.maxMinutes}
- Time limit: stop driving ${driveMinutes} minutes after the session starts.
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

function whoYouAreSection(p, task, app) {
  const knowledge = p.knowledge_level === 'blind' ? ['Nothing. You have never opened it.'] : [app.purpose.trim()];
  if (p.knowledge_level === 'expert') knowledge.push(app.vocabulary.trim());
  if (p.knows.length) knowledge.push(`You also know:\n\n${bullets(p.knows)}`);
  return `## Who you are

${p.label.trim()}. ${p.voice.trim()}

### What you came to do

${task.goal.trim()}

### What you know about this app

${knowledge.join('\n\n')}`;
}

function behaviourSection(p) {
  const lines = [BEHAVIOUR.tech_literacy[p.tech_literacy], BEHAVIOUR.reading[p.reading]];
  if (p.never.length) lines.push(`You will not do these, even if it means failing: ${p.never.join('; ')}.`);
  lines.push(...(p.device_context ?? []));
  return `### How you behave\n\n${bullets(lines)}`;
}

function render({ id, persona: p, taskId, task, account, app, run, instructions }) {
  const sections = [
    instructions.trim(),
    runSection({ id, p, taskId, task, run }),
    task.start === 'signed-in' && signInSection(account),
    whoYouAreSection(p, task, app),
    p.believes.length && `### What you assume, rightly or wrongly\n\n${bullets(p.believes)}`,
    behaviourSection(p),
    p.perceives === 'names' && `### How you perceive\n\n${NAMES_RULE}`,
    `### Your budget\n\nAt most ${p.patience.actions} actions. Give up after ${p.patience.dead_ends} actions in a row that make no progress: say that you are giving up, and stop.`,
  ];
  return sections.filter(Boolean).join('\n\n') + '\n';
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readYaml(file) {
  return JSON.parse(execFileSync('npx', ['--yes', 'js-yaml@4.3.2', file], { encoding: 'utf8' }));
}

function load(dir, id) {
  const file = `${dir}/${id}.yaml`;
  if (!ID.test(id)) fail(`${file}: the id must be lowercase letters, digits and dashes.`);
  if (!fs.existsSync(path.join(ROOT, file))) fail(`${file}: no such file.`);
  return readYaml(path.join(ROOT, file));
}

function main() {
  const id = process.argv[2] ?? '';
  const taskId = process.argv[3] || 'main';
  const persona = load('personas', id);
  const task = load('tasks', taskId);
  const appFile = path.join(ROOT, 'personas', '_app.yaml');
  const app = persona.knowledge_level !== 'blind' && fs.existsSync(appFile) ? readYaml(appFile) : {};

  const account = { username: process.env.PERSONA_TEST_USERNAME, password: process.env.PERSONA_TEST_PASSWORD };
  if (task.start === 'signed-in' && !(account.username && account.password)) {
    fail(`tasks/${taskId}.yaml: a signed-in task needs PERSONA_TEST_USERNAME and PERSONA_TEST_PASSWORD in the EAS preview environment.`);
  }

  const run = {
    appId: process.env.APP_ID,
    buildId: process.env.BUILD_ID,
    commit: process.env.GIT_COMMIT || 'unknown',
    maxMinutes: Number(process.env.MAX_MINUTES || SIMULATOR_MINUTE_LIMIT),
  };
  if (!run.appId || !run.buildId) fail('APP_ID and BUILD_ID must be set.');
  if (!Number.isInteger(run.maxMinutes) || run.maxMinutes < 1 || run.maxMinutes > SIMULATOR_MINUTE_LIMIT) {
    fail(`MAX_MINUTES must be a whole number from 1 to ${SIMULATOR_MINUTE_LIMIT}.`);
  }

  const instructions = fs.readFileSync(path.join(ROOT, '.eas', 'persona', 'prompt.md'), 'utf8');
  const prompt = render({ id, persona, taskId, task, account, app, run, instructions });
  if (prompt.length > PROMPT_LIMIT) fail(`The prompt is ${prompt.length} characters; the limit is ${PROMPT_LIMIT}.`);
  process.stdout.write(prompt);
}

main();
