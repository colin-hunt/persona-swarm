#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PROMPT_LIMIT = 32_000;
const SIMULATOR_MINUTE_LIMIT = 40;

export const BEHAVIOUR = {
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

export const VALUES = {
  knowledge_level: ['blind', 'briefed', 'expert'],
  tech_literacy: Object.keys(BEHAVIOUR.tech_literacy),
  reading: Object.keys(BEHAVIOUR.reading),
  perceives: ['screen', 'names'],
};

const NAMES_RULE =
  'You find controls only by their accessibility name. Before each tap, use `automation_find_view` to find the control by the name you expect. A control is usable only if its name says what it does. A control without a name does not exist for you, whatever the screenshot shows: never tap it by coordinates, and record it as `hidden`.';

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isList = (v) => Array.isArray(v) && v.every(isText);
const isCount = (v) => Number.isInteger(v) && v > 0;

export function validate(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['The file is not a YAML map.'];
  const errors = [];
  const known = ['label', 'knowledge_level', 'knows', 'believes', 'goal', 'tech_literacy', 'reading', 'patience', 'never', 'voice', 'perceives', 'device_context', 'notes'];
  for (const key of Object.keys(p)) if (!known.includes(key)) errors.push(`Unknown key "${key}".`);
  for (const key of ['label', 'goal', 'voice']) if (!isText(p[key])) errors.push(`"${key}" must be text.`);
  for (const key of ['knows', 'believes', 'never']) if (!isList(p[key])) errors.push(`"${key}" must be a list of text (use [] for none).`);
  for (const key of ['knowledge_level', 'tech_literacy', 'reading']) {
    if (!VALUES[key].includes(p[key])) errors.push(`"${key}" must be one of: ${VALUES[key].join(', ')}.`);
  }
  if (p.perceives !== undefined && !VALUES.perceives.includes(p.perceives)) errors.push('"perceives" must be screen or names.');
  if (p.device_context !== undefined && !isList(p.device_context)) errors.push('"device_context" must be a list of text.');
  if (p.notes !== undefined && !isText(p.notes)) errors.push('"notes" must be text.');
  if (!isCount(p.patience?.actions) || !isCount(p.patience?.dead_ends)) errors.push('"patience" needs positive whole numbers "actions" and "dead_ends".');
  if (p.knowledge_level === 'blind' && Array.isArray(p.knows) && p.knows.length) errors.push('A blind persona must have an empty "knows".');
  return errors;
}

export function validateApp(app, level) {
  const errors = [];
  if (level !== 'blind' && !isText(app?.purpose)) errors.push('_app.yaml needs "purpose" for a briefed or expert persona.');
  if (level === 'expert' && !isText(app?.vocabulary)) errors.push('_app.yaml needs "vocabulary" for an expert persona.');
  return errors;
}

const bullets = (items) => items.map((s) => `- ${s.trim()}`).join('\n');

export function render({ id, persona: p, app, run, instructions }) {
  const knowledge = p.knowledge_level === 'blind'
    ? ['Nothing. You have never opened it.']
    : [app.purpose.trim()];
  if (p.knowledge_level === 'expert') knowledge.push(app.vocabulary.trim());
  if (p.knows.length) knowledge.push(`You also know:\n\n${bullets(p.knows)}`);
  const behave = [
    BEHAVIOUR.tech_literacy[p.tech_literacy],
    BEHAVIOUR.reading[p.reading],
    ...(p.never.length ? [`You will not do these, even if it means failing: ${p.never.join('; ')}.`] : []),
    ...(p.device_context ?? []),
  ];
  const minutes = Number(run.maxMinutes);
  const driveMinutes = Math.min(Math.max(minutes - 10, 5), minutes - 0.5);
  const sections = [
    instructions.trim(),
    `## Run

- persona: \`${id}\`
- commit: \`${run.commit}\`
- \`simulator_start\`: \`appId\` ${run.appId}, \`buildId\` ${run.buildId}, \`name\` "Persona ${id} at ${run.commit.slice(0, 7)}", \`maxDurationMinutes\` ${minutes}
- Time limit: stop driving ${driveMinutes} minutes after the session starts.`,
    `## Who you are

${p.label.trim()}. ${p.voice.trim()}

### What you came to do

${p.goal.trim()}

### What you know about this app

${knowledge.join('\n\n')}`,
    p.believes.length ? `### What you assume, rightly or wrongly\n\n${bullets(p.believes)}` : '',
    `### How you behave\n\n${bullets(behave)}`,
    p.perceives === 'names' ? `### How you perceive\n\n${NAMES_RULE}` : '',
    `### Your budget

At most ${p.patience.actions} actions. Give up after ${p.patience.dead_ends} actions in a row that make no progress: say that you are giving up, and stop.`,
  ];
  return sections.filter(Boolean).join('\n\n') + '\n';
}

function readYaml(file) {
  const json = execFileSync('npx', ['--yes', 'js-yaml@4.3.2', file], { encoding: 'utf8' });
  return JSON.parse(json);
}

function main() {
  const id = process.argv[2] ?? '';
  const fail = (lines) => {
    console.error(lines.map((l) => `personas/${id}.yaml: ${l}`).join('\n'));
    process.exit(1);
  };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) fail(['The persona id must be lowercase letters, digits and dashes.']);
  const file = path.join(ROOT, 'personas', `${id}.yaml`);
  if (!fs.existsSync(file)) fail(['No such file.']);

  const persona = readYaml(file);
  const appFile = path.join(ROOT, 'personas', '_app.yaml');
  const app = persona?.knowledge_level !== 'blind' && fs.existsSync(appFile) ? readYaml(appFile) : {};
  const errors = [...validate(persona), ...validateApp(app, persona?.knowledge_level)];
  if (errors.length) fail(errors);

  const run = {
    appId: process.env.APP_ID,
    buildId: process.env.BUILD_ID,
    commit: process.env.GIT_COMMIT || 'unknown',
    maxMinutes: process.env.MAX_MINUTES || '40',
  };
  if (!run.appId || !run.buildId) fail(['APP_ID and BUILD_ID must be set.']);
  const minutes = Number(run.maxMinutes);
  if (!isCount(minutes) || minutes > SIMULATOR_MINUTE_LIMIT) {
    fail([`MAX_MINUTES must be a whole number from 1 to ${SIMULATOR_MINUTE_LIMIT}.`]);
  }

  const instructions = fs.readFileSync(path.join(ROOT, '.eas', 'persona', 'prompt.md'), 'utf8');
  const prompt = render({ id, persona, app, run, instructions });
  if (prompt.length > PROMPT_LIMIT) fail([`The prompt is ${prompt.length} characters; the limit is ${PROMPT_LIMIT}.`]);
  process.stdout.write(prompt);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
