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

const CHOICES = {
  knowledge_level: ['blind', 'briefed', 'expert'],
  tech_literacy: Object.keys(BEHAVIOUR.tech_literacy),
  reading: Object.keys(BEHAVIOUR.reading),
  perceives: ['screen', 'names'],
  start: ['fresh', 'signed-in'],
};

const PERSONA_KEYS = ['label', 'knowledge_level', 'knows', 'believes', 'tech_literacy', 'reading', 'patience', 'never', 'voice', 'perceives', 'device_context', 'notes'];
const TASK_KEYS = ['label', 'goal', 'done_when', 'start', 'notes'];

const NAMES_RULE =
  'You find controls only by their accessibility name. Before each tap, use `automation_find_view` to find the control by the name you expect. A control is usable only if its name says what it does. A control without a name does not exist for you, whatever the screenshot shows: never tap it by coordinates, and record it as `hidden`.';

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextList = (v) => Array.isArray(v) && v.every(isText);
const isCount = (v) => Number.isInteger(v) && v > 0;
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function unknownKeys(object, known) {
  return Object.keys(object).filter((key) => !known.includes(key)).map((key) => `Unknown key "${key}".`);
}

function notOneOf(object, key) {
  return CHOICES[key].includes(object[key]) ? [] : [`"${key}" must be one of: ${CHOICES[key].join(', ')}.`];
}

export function validatePersona(p) {
  if (!isMap(p)) return ['The file is not a YAML map.'];
  const errors = unknownKeys(p, PERSONA_KEYS);
  for (const key of ['label', 'voice']) if (!isText(p[key])) errors.push(`"${key}" must be text.`);
  for (const key of ['knows', 'believes', 'never']) if (!isTextList(p[key])) errors.push(`"${key}" must be a list of text (use [] for none).`);
  for (const key of ['knowledge_level', 'tech_literacy', 'reading']) errors.push(...notOneOf(p, key));
  if (p.perceives !== undefined) errors.push(...notOneOf(p, 'perceives'));
  if (p.device_context !== undefined && !isTextList(p.device_context)) errors.push('"device_context" must be a list of text.');
  if (p.notes !== undefined && !isText(p.notes)) errors.push('"notes" must be text.');
  if (!isCount(p.patience?.actions) || !isCount(p.patience?.dead_ends)) errors.push('"patience" needs positive whole numbers "actions" and "dead_ends".');
  if (p.knowledge_level === 'blind' && Array.isArray(p.knows) && p.knows.length) errors.push('A blind persona must have an empty "knows".');
  return errors;
}

export function validateTask(t) {
  if (!isMap(t)) return ['The file is not a YAML map.'];
  const errors = unknownKeys(t, TASK_KEYS);
  for (const key of ['label', 'goal', 'done_when']) if (!isText(t[key])) errors.push(`"${key}" must be text.`);
  errors.push(...notOneOf(t, 'start'));
  if (t.notes !== undefined && !isText(t.notes)) errors.push('"notes" must be text.');
  return errors;
}

export function validateApp(app, level) {
  const errors = [];
  if (level !== 'blind' && !isText(app?.purpose)) errors.push('_app.yaml needs "purpose" for a briefed or expert persona.');
  if (level === 'expert' && !isText(app?.vocabulary)) errors.push('_app.yaml needs "vocabulary" for an expert persona.');
  return errors;
}

const bullets = (items) => items.map((s) => `- ${s.trim()}`).join('\n');

function runSection({ id, taskId, task, run }) {
  const driveMinutes = Math.min(Math.max(run.maxMinutes - 10, 5), run.maxMinutes - 0.5);
  return `## Run

- persona: \`${id}\`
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

export function render({ id, persona: p, taskId, task, account, app, run, instructions }) {
  const sections = [
    instructions.trim(),
    runSection({ id, taskId, task, run }),
    task.start === 'signed-in' && signInSection(account),
    whoYouAreSection(p, task, app),
    p.believes.length && `### What you assume, rightly or wrongly\n\n${bullets(p.believes)}`,
    behaviourSection(p),
    p.perceives === 'names' && `### How you perceive\n\n${NAMES_RULE}`,
    `### Your budget\n\nAt most ${p.patience.actions} actions. Give up after ${p.patience.dead_ends} actions in a row that make no progress: say that you are giving up, and stop.`,
  ];
  return sections.filter(Boolean).join('\n\n') + '\n';
}

function fail(file, errors) {
  console.error(errors.map((e) => `${file}: ${e}`).join('\n'));
  process.exit(1);
}

function readYaml(file) {
  return JSON.parse(execFileSync('npx', ['--yes', 'js-yaml@4.3.2', file], { encoding: 'utf8' }));
}

function load(dir, id) {
  const file = `${dir}/${id}.yaml`;
  if (!ID.test(id)) fail(file, ['The id must be lowercase letters, digits and dashes.']);
  if (!fs.existsSync(path.join(ROOT, file))) fail(file, ['No such file.']);
  return [file, readYaml(path.join(ROOT, file))];
}

function main() {
  const id = process.argv[2] ?? '';
  const taskId = process.argv[3] || 'main';

  const [personaFile, persona] = load('personas', id);
  const appFile = path.join(ROOT, 'personas', '_app.yaml');
  const app = persona?.knowledge_level !== 'blind' && fs.existsSync(appFile) ? readYaml(appFile) : {};
  const personaErrors = [...validatePersona(persona), ...validateApp(app, persona?.knowledge_level)];
  if (personaErrors.length) fail(personaFile, personaErrors);

  const [taskFile, task] = load('tasks', taskId);
  const taskErrors = validateTask(task);
  if (taskErrors.length) fail(taskFile, taskErrors);

  const account = { username: process.env.PERSONA_TEST_USERNAME, password: process.env.PERSONA_TEST_PASSWORD };
  if (task.start === 'signed-in' && !(isText(account.username) && isText(account.password))) {
    fail(taskFile, ['A signed-in task needs PERSONA_TEST_USERNAME and PERSONA_TEST_PASSWORD in the EAS preview environment.']);
  }

  const run = {
    appId: process.env.APP_ID,
    buildId: process.env.BUILD_ID,
    commit: process.env.GIT_COMMIT || 'unknown',
    maxMinutes: Number(process.env.MAX_MINUTES || SIMULATOR_MINUTE_LIMIT),
  };
  if (!run.appId || !run.buildId) fail('render.mjs', ['APP_ID and BUILD_ID must be set.']);
  if (!isCount(run.maxMinutes) || run.maxMinutes > SIMULATOR_MINUTE_LIMIT) {
    fail('render.mjs', [`MAX_MINUTES must be a whole number from 1 to ${SIMULATOR_MINUTE_LIMIT}.`]);
  }

  const instructions = fs.readFileSync(path.join(ROOT, '.eas', 'persona', 'prompt.md'), 'utf8');
  const prompt = render({ id, persona, taskId, task, account, app, run, instructions });
  if (prompt.length > PROMPT_LIMIT) fail('render.mjs', [`The prompt is ${prompt.length} characters; the limit is ${PROMPT_LIMIT}.`]);
  process.stdout.write(prompt);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
