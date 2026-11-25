import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { render, validate, validateApp, validateTask } from '../.eas/persona/render.mjs';

const app = { purpose: 'PURPOSE-SENTENCE', vocabulary: 'VOCABULARY-LIST' };
const run = { appId: 'app-1', buildId: 'build-1', commit: 'abcdef1234', maxMinutes: '40' };
const persona = (over = {}) => ({
  label: 'Tester',
  knowledge_level: 'blind',
  knows: [],
  believes: ['corners add things'],
  tech_literacy: 'low',
  reading: 'skips',
  patience: { actions: 15, dead_ends: 2 },
  never: ['create an account'],
  voice: 'Plain.',
  notes: 'SECRET-NOTES',
  ...over,
});
const task = (over = {}) => ({
  label: 'First list',
  start: 'fresh',
  goal: 'TASK-GOAL',
  done_when: 'DONE-WHEN',
  notes: 'TASK-NOTES',
  ...over,
});
const account = { username: 'tester@example.com', password: 'PASSWORD-1' };
const prompt = (p, runValues = run, appBrief = app, t = task()) => render({
  id: 'tester', persona: p, taskId: 'first-list', task: t, account, app: appBrief, run: runValues, instructions: '# Instructions',
});

test('a valid persona has no errors', () => {
  assert.deepEqual(validate(persona()), []);
});

test('missing keys, bad values and unknown keys are each reported', () => {
  const errors = validate({ ...persona({ reading: 'scans', patience: { actions: 0 } }), voice: undefined, id: 'x' });
  assert.ok(errors.some((e) => e.includes('"voice"')));
  assert.ok(errors.some((e) => e.includes('"reading"')));
  assert.ok(errors.some((e) => e.includes('"patience"')));
  assert.ok(errors.some((e) => e.includes('Unknown key "id"')));
});

test('a persona no longer carries a goal; the task does', () => {
  assert.ok(validate(persona({ goal: 'x' })).some((e) => e.includes('Unknown key "goal"')));
  assert.deepEqual(validateTask(task()), []);
  const errors = validateTask({ ...task({ start: 'logged-in' }), done_when: undefined, steps: [] });
  assert.ok(errors.some((e) => e.includes('"start"')));
  assert.ok(errors.some((e) => e.includes('"done_when"')));
  assert.ok(errors.some((e) => e.includes('Unknown key "steps"')));
});

test('the task sets the goal, the success check and the session name', () => {
  const text = prompt(persona());
  assert.ok(text.includes('### What you came to do\n\nTASK-GOAL'));
  assert.ok(text.includes('DONE-WHEN'));
  assert.ok(text.includes('- task: `first-list`'));
  assert.ok(text.includes('"Persona tester first-list at abcdef1"'));
  assert.ok(!text.includes('TASK-NOTES'));
});

test('only a signed-in task gets the sign-in step and the account', () => {
  const fresh = prompt(persona());
  assert.ok(!fresh.includes('## Sign in'));
  assert.ok(!fresh.includes('PASSWORD-1'));
  const signedIn = prompt(persona(), run, app, task({ start: 'signed-in' }));
  assert.ok(signedIn.includes('## Sign in before the drive'));
  assert.ok(signedIn.includes('`tester@example.com`'));
  assert.ok(signedIn.includes('`PASSWORD-1`'));
});

test('a blind persona may not know anything', () => {
  assert.ok(validate(persona({ knows: ['the plus adds a list'] })).some((e) => e.includes('blind')));
});

test('_app.yaml must hold what the level needs', () => {
  assert.deepEqual(validateApp({}, 'blind'), []);
  assert.equal(validateApp({}, 'briefed').length, 1);
  assert.equal(validateApp({ purpose: 'x' }, 'expert').length, 1);
});

test('blind gets nothing about the app', () => {
  const text = prompt(persona());
  assert.ok(!text.includes('PURPOSE-SENTENCE'));
  assert.ok(!text.includes('VOCABULARY-LIST'));
  assert.ok(text.includes('Nothing. You have never opened it.'));
});

test('briefed gets the purpose only', () => {
  const text = prompt(persona({ knowledge_level: 'briefed' }));
  assert.ok(text.includes('PURPOSE-SENTENCE'));
  assert.ok(!text.includes('VOCABULARY-LIST'));
});

test('expert gets the purpose and the vocabulary', () => {
  const text = prompt(persona({ knowledge_level: 'expert' }));
  assert.ok(text.includes('PURPOSE-SENTENCE'));
  assert.ok(text.includes('VOCABULARY-LIST'));
});

test('notes never reach the agent', () => {
  for (const level of ['blind', 'briefed', 'expert']) {
    assert.ok(!prompt(persona({ knowledge_level: level })).includes('SECRET-NOTES'));
  }
});

test('the names rule appears only for perceives: names', () => {
  assert.ok(!prompt(persona()).includes('### How you perceive'));
  assert.ok(prompt(persona({ perceives: 'names' })).includes('### How you perceive'));
});

test('the run block carries the session values and a time limit inside the cap', () => {
  const text = prompt(persona());
  assert.ok(text.includes('`appId` app-1'));
  assert.ok(text.includes('`buildId` build-1'));
  assert.ok(text.includes('`maxDurationMinutes` 40'));
  assert.ok(text.includes('stop driving 30 minutes'));
  assert.ok(text.includes('At most 15 actions'));
});

test('briefed uses declared knowledge without reading the vocabulary', () => {
  const text = prompt(persona({ knowledge_level: 'briefed', knows: ['I used it yesterday'] }), run, {
    purpose: app.purpose,
    vocabulary: ['expert-only'],
  });
  assert.ok(text.includes('I used it yesterday'));
  assert.ok(!text.includes('expert-only'));
});

test('a short session leaves time to stop the simulator', () => {
  const text = prompt(persona(), { ...run, maxMinutes: '1' });
  assert.ok(text.includes('`maxDurationMinutes` 1'));
  assert.ok(text.includes('stop driving 0.5 minutes'));
});

test('reports: the run ID comes from a URL or a bare ID', async () => {
  const { runIdFrom } = await import('../.eas/persona/reports.mjs');
  const id = '01a21084-f02b-7c73-9290-dab99cd53b5c';
  assert.equal(runIdFrom(id), id);
  assert.equal(runIdFrom(`https://expo.dev/projects/p/workflows/${id}`), id);
  assert.equal(runIdFrom('nothing'), undefined);
});

test('reports: the last persona_report message in a log is the report', async () => {
  const { reportFromLog } = await import('../.eas/persona/reports.mjs');
  const line = (msg) => JSON.stringify({ msg });
  const log = ['not json', line('Agent: report\npersona_report: 1\noutcome: abandoned\n'), line('done')].join('\n');
  assert.equal(reportFromLog(log).outcome, 'abandoned');
  assert.equal(reportFromLog(line('setup')), null);
});

test('reports: the prompt template is not taken for a report', async () => {
  const { reportFromLog } = await import('../.eas/persona/reports.mjs');
  const template = fs.readFileSync(new URL('../.eas/persona/prompt.md', import.meta.url), 'utf8');
  assert.equal(reportFromLog(JSON.stringify({ msg: template })), null);
});

test('check-claude: only a valid, unexpired Anthropic connection counts', async () => {
  const { claudeConnected } = await import('../.eas/persona/check-claude.mjs');
  const now = new Date('2026-11-25T00:00:00Z');
  assert.equal(claudeConnected([], now), false);
  assert.equal(claudeConnected([{ provider: 'ANTHROPIC', status: 'INVALID', expiresAt: null }], now), false);
  assert.equal(claudeConnected([{ provider: 'ANTHROPIC', status: 'VALID', expiresAt: '2026-11-24T06:39:37Z' }], now), false);
  assert.equal(claudeConnected([{ provider: 'OPENAI', status: 'VALID', expiresAt: null }], now), false);
  assert.equal(claudeConnected([{ provider: 'ANTHROPIC', status: 'VALID', expiresAt: '2026-12-24T00:00:00Z' }], now), true);
});

test('merge-eas-json: adds the profile and version source, keeps other profiles, refuses a non-simulator profile', async () => {
  const { mergeEasJson } = await import('../.eas/persona/merge-eas-json.mjs');
  const json = { build: { production: { autoIncrement: true } } };
  assert.equal(mergeEasJson(json).length, 2);
  assert.deepEqual(json.build.production, { autoIncrement: true });
  assert.equal(json.build['preview-simulator'].ios.simulator, true);
  assert.equal(json.cli.appVersionSource, 'local');
  assert.deepEqual(mergeEasJson(json), []);
  assert.throws(() => mergeEasJson({ build: { 'preview-simulator': { ios: {} } } }));
});
