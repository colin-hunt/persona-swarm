# Set up Persona Swarm in an Expo app

You are a coding agent. Follow these steps in order, in the user's Expo app.
Run each command, then do its check. If a check fails and the step does not
say how to fix it, stop and tell the human what failed. Do not skip ahead.

The result: five persona jobs that drive the app on cloud iOS simulators and
report where each persona hesitates or gives up. Source:
https://github.com/colin-hunt/persona-swarm

Rules for the whole setup:

- Use `npx eas-cli@latest` for every EAS command (written `eas` below).
- Never overwrite a file the app already has without reading it first.
- Run no EAS workflow except the one in step 8.

## 1. Find the app root

The app root holds `package.json` with `expo` in `dependencies`, and an
`app.json`, `app.config.js` or `app.config.ts`. In a monorepo, it is the app's
folder, not the repo root. Run every later command from the app root.

```sh
node -e "const p=require('./package.json');if(!(p.dependencies||{}).expo)throw new Error('expo is not a dependency here')"
ls app.json app.config.js app.config.ts 2>/dev/null
git rev-parse --show-toplevel
```

Check: the first command prints nothing, the second lists one file, and the
third prints a path. If there is no git repo, ask the human whether to run
`git init`.

## 2. Check the EAS login and project

```sh
npx eas-cli@latest whoami
npx expo config --json | node -e "const c=JSON.parse(require('fs').readFileSync(0));console.log(JSON.stringify({projectId:c.extra?.eas?.projectId,owner:c.owner,slug:c.slug,bundleIdentifier:c.ios?.bundleIdentifier}))"
```

- `expo config` fails because packages are missing: run the app's install
  command (`npm install`, `yarn`, `pnpm install` or `bun install`, by lockfile),
  then run it again.
- `whoami` fails: ask the human to run `npx eas-cli@latest login`, or to set
  `EXPO_TOKEN` in your environment. Then run it again.
- `projectId` is missing: run `npx eas-cli@latest init --non-interactive`
  (add `--account <name>` if the human names an account). If it fails because
  the app config is dynamic, show the human the output; it says which line to
  add.
- `bundleIdentifier` is missing: the iOS build will fail. If the app has
  `app.json`, add `"ios": { "bundleIdentifier": "com.<owner>.<slug>" }` under
  `expo` (lowercase, letters, digits and dots only; merge with any `ios` key
  that is there). If the config is `app.config.js` or `.ts`, ask the human for
  the identifier and where to set it.

Check: running the `expo config` command again prints a `projectId` and a
`bundleIdentifier`.

## 3. Get the Persona Swarm files

Clone into a temporary folder:

```sh
PS_SRC="$(mktemp -d)/persona-swarm"
git clone --depth 1 https://github.com/colin-hunt/persona-swarm.git "$PS_SRC"
```

- Public repo: this works with no login. Raw URLs also work, for example
  `curl -fsSL https://raw.githubusercontent.com/colin-hunt/persona-swarm/main/SETUP.md`.
- Private repo: raw URLs return 404 without a token. Use the clone with git
  credentials that can read the repo, or `gh repo clone colin-hunt/persona-swarm "$PS_SRC" -- --depth 1`
  if `gh auth status` passes. If both fail, ask the human for read access.

Check: `ls "$PS_SRC/.eas/persona/render.mjs" "$PS_SRC/.eas/workflows/persona-swarm.yml"`
lists both files.

## 4. Copy the files into the app

```sh
ls .eas/persona .eas/workflows/persona-swarm.yml .eas/workflows/persona-run.yml personas 2>/dev/null
```

If that lists anything, Persona Swarm (or a folder with the same name) is
already here: show the human and ask before you replace it. Otherwise:

```sh
mkdir -p .eas/persona .eas/workflows personas
cp "$PS_SRC/.eas/persona/prompt.md" "$PS_SRC/.eas/persona/render.mjs" .eas/persona/
cp "$PS_SRC/.eas/workflows/persona-swarm.yml" "$PS_SRC/.eas/workflows/persona-run.yml" .eas/workflows/
cp "$PS_SRC"/personas/*.yaml "$PS_SRC/personas/_SCHEMA.md" personas/
```

Keep the app's other files in `.eas/workflows/`. The two workflows refer to
each other and to these paths; do not rename or move them.

Check: `ls .eas/persona .eas/workflows personas` shows `prompt.md`,
`render.mjs`, both workflow files, `_app.yaml`, `_SCHEMA.md` and five persona
files.

## 5. Add the `preview-simulator` build profile

If there is no `eas.json`, create it with `{ "build": {} }` first. Then merge
the profile in. This keeps every existing key and profile:

```sh
node -e "
const fs=require('fs');const f='eas.json';const j=JSON.parse(fs.readFileSync(f,'utf8'));
j.build??={};const p=j.build['preview-simulator'];
if(p&&!(p.ios&&p.ios.simulator===true)){console.error('preview-simulator exists but is not an iOS simulator build. Ask the human.');process.exit(1)}
j.build['preview-simulator']=p??{environment:'preview',ios:{simulator:true}};
fs.writeFileSync(f,JSON.stringify(j,null,2)+'\n');console.log(JSON.stringify(j.build['preview-simulator']))"
```

If `eas.json` has comments, this command fails on parse: add the profile by
hand instead, as a sibling of the other profiles under `build`:
`"preview-simulator": { "environment": "preview", "ios": { "simulator": true } }`.

The workflows build in the EAS `preview` environment. If the app needs
environment variables to build or start (API URLs, keys), list them with
`npx eas-cli@latest env:list --environment preview` and tell the human which
are missing; never invent values.

Check: `node -e "console.log(require('./eas.json').build['preview-simulator'])"`
prints a profile with `ios: { simulator: true }`, and the other profiles are
unchanged (`git diff eas.json`).

## 6. Describe the app and fit the personas to it

Read the app's `README.md`, its app config (`name`, `description`) and its
main screens or routes (`app/`, `src/screens/` or similar). From them, write
`personas/_app.yaml`:

```yaml
purpose: >-
  One sentence: what the app is for, in a user's words.

vocabulary: |
  - <Feature name as shown on screen> does <what>.
  - 3 to 8 lines, using the labels the app shows.
```

Then rewrite the sample goals, which were written for a checklist app. In
each of the five persona files, replace `goal` with a task that persona
can try on a fresh install of this app, in their words, with no screen or
feature names. Keep every other key unless it no longer makes sense for this
app. Pick the app's main task (the first thing a new user would do):

| File | Goal shape |
| --- | --- |
| `first-timer.yaml` | Do the main task once. |
| `skeptic.yaml` | Try the main task without giving personal information. |
| `returning-lapsed.yaml` | Do the main task "the way I did last time". |
| `power-user.yaml` | Do the main task in as few taps as possible. |
| `low-vision.yaml` | Do the main task, with one concrete step that needs two controls. |

If the app needs a sign-in before any use, say so to the human: most personas
will end as `wall`, which is a true result but may not be what they want.

Check: every persona renders. Run:

```sh
for p in first-timer skeptic returning-lapsed power-user low-vision; do
  APP_ID=check BUILD_ID=check node .eas/persona/render.mjs "$p" > /dev/null && echo "$p ok"
done
grep -n -i -E "checklist|errand|make a list" personas/*.yaml
```

Each persona prints `ok`. The `grep` prints nothing, unless this app is
itself about checklists or errands.

## 7. Ask the human for what you cannot set up

You cannot turn these on from the CLI. Ask the human, in one message:

1. "Does the Expo account that owns `<owner>/<slug>` have Expo Simulators
   access? (https://docs.expo.dev/eas/simulators/)"
2. "Is Claude connected on that Expo account? The persona jobs are EAS
   `agent` jobs with `agent_kind: claude-code` and use the account's Claude
   connection."
3. "A run with `max_minutes=5` uses up to 25 simulator minutes and one iOS
   simulator build. May I start one?"

Fill in `<owner>/<slug>` from step 2. Wait for a yes to all three. If the
human says no to 1 or 2, stop here and report what is set up.

A light probe for item 1: `npx eas-cli@latest simulator:list --json`. If it
fails with an access or permission error, Simulators access is missing.

## 8. Validate and start one run

```sh
npx eas-cli@latest workflow:validate .eas/workflows/persona-run.yml --non-interactive
npx eas-cli@latest workflow:validate .eas/workflows/persona-swarm.yml --non-interactive
```

Check: both pass. Fix and repeat until they do. Then start one run:

```sh
npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=5 --non-interactive
```

Check: the command prints a link to the run on expo.dev. Do not wait for the
run to finish; the first run also builds the app.

## 9. Report

Tell the human, in at most six lines:

- the run URL from step 8;
- the files you added or changed (`.eas/persona/`, two workflows, `personas/`,
  `eas.json`, and the app config if step 2 changed it);
- the five goals you wrote;
- where results appear: the **Personas** doc on the run page lists each job's
  status, and each `Persona <name>` agent job's log holds its report;
- how to run again:
  `npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=15`.

Offer to commit the new files on a branch. Do not commit without a yes.
Remove the temporary clone: `rm -rf "$PS_SRC"`.
