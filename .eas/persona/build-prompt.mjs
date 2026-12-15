#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PROMPT_LIMIT = 32_768;
const ID = /^[a-z0-9][a-z0-9-]*$/;
const REPORT_ARTIFACT = 'persona-report';
const HEREDOC_END = 'PERSONA_REPORT_END';

// Sets one output per persona in personas/: its id with dashes as underscores.
function main() {
  const taskId = required('TASK');
  const buildId = required('BUILD_ID');
  const personaIds = fs
    .readdirSync(path.join(ROOT, 'personas'))
    .filter((file) => file.endsWith('.yaml') && !file.startsWith('_'))
    .map((file) => file.slice(0, -'.yaml'.length));

  for (const personaId of personaIds) {
    const prompt = buildPrompt({ personaId, taskId, buildId }) + deviceSection(buildId);
    if (prompt.length > PROMPT_LIMIT) fail(`personas/${personaId}.yaml: the prompt is ${prompt.length} characters; the limit is ${PROMPT_LIMIT}.`);
    execFileSync('set-output', [personaId.replaceAll('-', '_'), prompt], { stdio: 'inherit' });
    console.log(`${personaId}: ${prompt.length} characters`);
  }
}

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
  'You find controls only by their accessibility name, as a screen reader announces it. Before each tap, decide the name you expect the control to have, and check it with `automation_find_view`. A control is usable only if a name you would expect finds it. If no name you would guess finds the control, it does not exist for you, whatever the screenshot shows: never tap it by coordinates, and record it as `hidden`.';

function buildPrompt({ personaId, taskId, buildId }) {
  const persona = loadYaml('personas', personaId);
  const { app, task } = loadAppAndTask(taskId);

  const account = { username: process.env.PERSONA_TEST_USERNAME, password: process.env.PERSONA_TEST_PASSWORD };
  if (task.start === 'signed-in' && !(account.username && account.password)) {
    fail(`tasks/${taskId}.yaml: a signed-in task needs PERSONA_TEST_USERNAME and PERSONA_TEST_PASSWORD in the EAS preview environment.`);
  }
  const runInfo = { buildId, commit: process.env.GIT_COMMIT || 'unknown' };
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
  return sections.filter(Boolean).join('\n\n') + '\n';
}

function runSection({ personaId, persona, taskId, task, runInfo }) {
  return `## Run

- persona: \`${personaId}\`
- label: ${persona.label.trim()}
- task: \`${taskId}\`
- commit: \`${runInfo.commit}\`
- build: \`${runInfo.buildId}\`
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

// The app's own description and task, which the setting-up agent writes (SETUP.md step 3).
function loadAppAndTask(taskId) {
  const appFile = 'personas/_app.yaml';
  const taskFile = `tasks/${taskId}.yaml`;
  if (!ID.test(taskId)) fail(`${taskFile}: the id must be lowercase letters, digits and dashes.`);
  for (const file of [appFile, taskFile]) {
    if (!fs.existsSync(path.join(ROOT, file))) fail(`${file} is missing. ${WRITE_IT}`);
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

function deviceSection(buildId) {
  return `
## Device

Use the Expo MCP tools. Start one iOS simulator with \`simulator_start\`:
platform iOS, build \`${buildId}\`, \`maxDurationMinutes\` 15. Wait with
\`simulator_get\` until it is \`IN_PROGRESS\`, and keep its session ID and
\`dashboardUrl\`. If it is \`STOPPED\` or \`ERRORED\` instead, the outcome is
\`blocked-by-environment\`: go to "Save the report".

- \`automation_take_screenshot\`: see the screen.
- \`automation_find_view\`: check whether a view with a given accessibility
  name or test ID is on screen, and where. It cannot list the elements.
- \`automation_tap\`: tap. \`automation_type\`: type into a field.
  \`automation_scroll\`: scroll.

If a tool call is denied or fails twice in a row, the outcome is
\`blocked-by-environment\`. Do not build, and do not start a second
simulator. When the drive ends, stop the simulator with \`simulator_stop\` and
check that it is stopped.

## Save the report

The run reads your report only from the sandbox artifact named
\`${REPORT_ARTIFACT}\`. Write it even when the drive could not start.

1. Write the report, then the record, then one last line
   \`session: <dashboardUrl>\` (\`session: none\` if no simulator started).
2. Create one sandbox with \`sandbox_create\`: this project's \`appId\`,
   \`operatingSystem\` LINUX, \`resourceClass\` MEDIUM, \`maxDurationMinutes\`
   5, \`waitForReady\` true, and no \`projectArchive\`. Call \`sandbox_wait\`
   until it is \`RUNNING\`.
3. Write the text to \`report.md\` with one \`sandbox_exec\` call:
   \`cat > report.md <<'${HEREDOC_END}'\`, a newline, the text, a newline,
   and \`${HEREDOC_END}\`. Then run \`tail -n 3 report.md\` and check that the
   file ends with the session line.
4. Upload it with \`sandbox_artifact_create\`, path \`report.md\` and name
   \`${REPORT_ARTIFACT}\`. If the status is \`uploading\`, call
   \`sandbox_artifact_get\` until \`downloadUrl\` is set.
5. Stop the sandbox with \`sandbox_stop\`, only after the upload is done.

Your final response repeats the report's header line and the \`finding\`.
`;
}

function required(name) {
  const value = process.env[name];
  if (!value) fail(`${name} must be set.`);
  return value;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

main();
