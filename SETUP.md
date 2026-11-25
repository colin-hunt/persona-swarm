# Set up Persona Swarm in an Expo app

You are a coding agent. Follow these steps in order, in the user's Expo app.
Run each command, then do its check. If a check fails and the step does not
say how to fix it, stop and tell the human what failed. Do not skip ahead.

The result: five persona jobs that each try one task (by default `main`, the
app's first task) on cloud iOS simulators and report where each persona
hesitates or gives up. Personas in `personas/` say who uses the app; tasks in
`tasks/` say what they try to do. Source:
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
node -e 'const p=require("./package.json");if(!(p.dependencies||{}).expo)throw new Error("expo is not a dependency here")'
ls app.json app.config.js app.config.ts 2>/dev/null
git rev-parse --show-toplevel
```

Check: the first command prints nothing, the second lists one file, and the
third prints a path. If there is no git repo, ask the human whether to run
`git init`.

## 2. Choose the account, then check the EAS project

```sh
set -o pipefail; npx eas-cli@latest whoami | sed '/@/d'
npx expo config --json | node -e 'const c=JSON.parse(require("fs").readFileSync(0));console.log(JSON.stringify({projectId:c.extra?.eas?.projectId,owner:c.owner,slug:c.slug,bundleIdentifier:c.ios?.bundleIdentifier}))'
```

The `sed` keeps the email address out of the log, and `pipefail` keeps a
failed `whoami` from looking like a pass. It prints the username and
the accounts you can use.

- `whoami` fails: ask the human to run `npx eas-cli@latest login`, or to set
  `EXPO_TOKEN` in your environment. Then run it again.
- `expo config` fails because packages are missing: run the app's install
  command (`npm install`, `yarn`, `pnpm install` or `bun install`, by lockfile),
  then run it again.
- `projectId` is set: the account that owns the project is `owner`, or the
  `whoami` username if `owner` is empty (a personal account often has no
  `owner`). Use that account below.
- `projectId` is missing: ask the human which account must own the project.
  List the accounts from `whoami`, and say that this account needs Expo
  Simulators access and a valid Claude connection (step 7). Then run
  `npx eas-cli@latest init --non-interactive --account <account>`. Without
  `--account`, it fails when the login has more than one account. If it fails
  because the app config is dynamic, show the human the output; it says which
  line to add.

Then set the iOS bundle identifier, or the iOS build fails. Compute it from
the owner and slug (lowercase, only letters, digits and dots):

```sh
node -e 'const [o,s]=process.argv.slice(1).map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,"").replace(/^(\d)/,"a$1"));console.log("com."+o+"."+s)' "<account>" "<slug>"
```

- `bundleIdentifier` is missing and the app has `app.json`: add
  `"ios": { "bundleIdentifier": "<computed>" }` under `expo`, merged with any
  `ios` key that is there.
- `bundleIdentifier` is missing and the config is `app.config.js` or `.ts`:
  ask the human for the identifier and where to set it.
- `bundleIdentifier` was set by you earlier for another owner (for example,
  before the human chose a different account): compute it again and replace it.
  Never change an identifier the app already had.

Check: running the `expo config` command again prints a `projectId` and a
`bundleIdentifier`. `owner` is the chosen account, or empty when that account
is the `whoami` username.

## 3. Get the Persona Swarm files

Clone into a fixed temporary folder. Shell variables may not survive between
your commands, so start every later command that uses `PS_SRC` with
`PS_SRC="${TMPDIR:-/tmp}/persona-swarm-src"` (the first line below). The files are on branch `initial` until pull
request #1 merges into `main`; this takes `main` if it has them, and
`initial` otherwise:

```sh
PS_SRC="${TMPDIR:-/tmp}/persona-swarm-src"
rm -rf "$PS_SRC"
export GIT_TERMINAL_PROMPT=0
git clone --depth 1 https://github.com/colin-hunt/persona-swarm.git "$PS_SRC"
[ -f "$PS_SRC/.eas/persona/render.mjs" ] || { rm -rf "$PS_SRC"; git clone --depth 1 --branch initial https://github.com/colin-hunt/persona-swarm.git "$PS_SRC"; }
```

- Public repo: the clone works with no login. Raw URLs also work, for example
  `curl -fsSL https://raw.githubusercontent.com/colin-hunt/persona-swarm/main/SETUP.md`
  (use `initial` in place of `main` before the merge).
- Private repo: raw URLs return 404 without a token. Use the clone with git
  credentials that can read the repo, or
  `gh repo clone colin-hunt/persona-swarm "$PS_SRC" -- --depth 1 --branch initial`
  if `gh auth status` passes. If both fail, ask the human for read access.

Check: `ls "$PS_SRC/.eas/persona/render.mjs" "$PS_SRC/.eas/workflows/persona-swarm.yml"`
lists both files.

## 4. Copy the files into the app

```sh
ls .eas/persona .eas/workflows/persona-swarm.yml .eas/workflows/persona-run.yml personas tasks 2>/dev/null
```

If that lists anything, Persona Swarm (or a folder with the same name) is
already here: show the human and ask before you replace it. Otherwise:

```sh
PS_SRC="${TMPDIR:-/tmp}/persona-swarm-src"
mkdir -p .eas/persona .eas/workflows personas tasks
cp "$PS_SRC"/.eas/persona/* .eas/persona/
cp "$PS_SRC/.eas/workflows/persona-swarm.yml" "$PS_SRC/.eas/workflows/persona-run.yml" .eas/workflows/
cp "$PS_SRC"/personas/*.yaml "$PS_SRC/personas/_SCHEMA.md" personas/
cp "$PS_SRC"/tasks/*.yaml "$PS_SRC/tasks/_SCHEMA.md" tasks/
```

Keep the app's other files in `.eas/workflows/`. The two workflows refer to
each other and to these paths; do not rename or move them.

Check: `ls .eas/persona .eas/workflows personas tasks` shows `prompt.md`,
`render.mjs`, `reports.mjs`, `check-claude.mjs`, `merge-eas-json.mjs`,
`expo-api.mjs`, both workflow files, `_app.yaml`, `_SCHEMA.md` and five persona
files in `personas/`, and `_SCHEMA.md`, `main.yaml` and `finish-an-item.yaml`
in `tasks/`.

## 5. Add the `preview-simulator` build profile

Run:

```sh
node .eas/persona/merge-eas-json.mjs
```

- No `eas.json`: it creates one with the profile and
  `cli.appVersionSource` `remote`.
- An existing `eas.json`: it adds the profile, and `cli.appVersionSource`
  `local` if that is missing (EAS warns on every build without it; `local`
  keeps the app's versions in its app config). It keeps every other key and
  profile, but rewrites the file with 2-space indents. Tell the human in step 9.
- It fails if `eas.json` has comments, or if a `preview-simulator` profile is
  there but is not an iOS simulator build. Then make the changes by hand, or ask
  the human.

Check: it ends with `profiles:` and the profile names. Every profile the app
had before is still in that list.

The workflows build in the EAS `preview` environment. If the app needs
environment variables to build or start (API URLs, keys), list them with
`npx eas-cli@latest env:list --environment preview` and tell the human which
are missing; never invent values.

## 6. Describe the app and write its tasks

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

The sample tasks were written for a checklist app. Delete
`tasks/finish-an-item.yaml`, then rewrite `tasks/main.yaml` as the app's main
task: the first thing a new user would do. `tasks/_SCHEMA.md` has the keys.

```yaml
label: <short name>
start: fresh
goal: "<what the person wants, in their words, with no screen or feature names>"
done_when: >-
  <what is on screen once it is done>
```

If the app needs an account before any use, make `main` its sign-up, with
`start: fresh`. Then add one or two more tasks for the app's next most
important flows (for example, after sign-up: the first real thing a user
does). Use `start: signed-in` for a task that needs an account or saved data;
those need a test account (step 7).

If the app is still a starter template (for example the `create-expo-app`
tabs screens), it has no real task. Write `tasks/main.yaml` exactly as:

```yaml
label: Explore the app
start: fresh
goal: "Find out what this app does and try each part of it once"
done_when: >-
  Every tab or main screen has been opened at least once.
```

For `_app.yaml`, write `purpose: An Expo starter app with a few sample screens.`
and list the visible tab names under `vocabulary`. Tell the human that the
results describe the template until the app has its own screens.

In each persona file, keep a line that describes the person (habits,
patience, refusals, voice) and delete a line that claims something about this
app that is not true (a feature, saved data). Add no app facts to a `blind`
persona. Personas have no `goal`; the task gives it.

Check: every persona renders with every `fresh` task. Run, with each task ID
in place of `main`:

```sh
for p in first-timer skeptic returning-lapsed power-user low-vision; do
  APP_ID=check BUILD_ID=check node .eas/persona/render.mjs "$p" main > /dev/null && echo "$p ok"
done
grep -n -i -E "checklist|errand|list" personas/*.yaml tasks/*.yaml || true
```

Each persona prints `ok`. Read each line the `grep` prints: change it if it
is about a checklist app and this app is not one. To check a `signed-in` task
before the human sets the account, add `PERSONA_TEST_USERNAME=check
PERSONA_TEST_PASSWORD=check` before `node`.

## 7. Check what only the human can set up

Check the Claude connection on the owner account:

```sh
node .eas/persona/check-claude.mjs "<account>"
```

It reads the account through the Expo API with `EXPO_TOKEN` if set, or else
the EAS CLI login, and never prints the token. Prefer `EXPO_TOKEN` if the
human does not want you to read the CLI login.

`claude: NOT connected` covers no connection, `INVALID`, `UNABLE_TO_VERIFY`
and an `expiresAt` in the past. Then the human must connect Claude again on
that account in the Expo dashboard (account settings on expo.dev), and you
run the check again.

A light probe for Simulators access: `npx eas-cli@latest simulator:list --json`.
If it fails with an access or permission error, the access is missing. A pass
does not prove the access, so still ask.

If the human already answered any of the questions below (for example in the
request that started this setup), use that answer and do not ask it again.
Ask the rest in one message:

1. "Does the Expo account `<account>` have Expo Simulators access?
   (https://docs.expo.dev/eas/simulators/)"
2. Only if the check failed: "Claude is not connected (or the connection
   expired) on `<account>`. Please connect Claude again in that account's
   settings on expo.dev, then tell me."
3. Only if a task has `start: signed-in`: "Task `<id>` starts signed in. Please
   create a test account that only these tests use (with the data the task
   needs, such as <example>), and add it to the EAS `preview` environment:
   `npx eas-cli@latest env:create --environment preview --name PERSONA_TEST_USERNAME --value '<username>' --visibility sensitive`
   and the same for `PERSONA_TEST_PASSWORD` with `--visibility secret`. The
   password goes into the agent's prompt, so it can show in job logs." Do not
   ask for the password yourself.
4. "A run with `max_minutes=5` uses up to 25 simulator minutes and one iOS
   simulator build. May I start one?"

Wait for a yes to each. If the human says no to 1 or 2, stop here and report
what is set up. If they say no to 3, the `signed-in` tasks cannot run yet; the
`main` run in step 8 can.

## 8. Validate and start one run

```sh
npx eas-cli@latest workflow:validate .eas/workflows/persona-run.yml --non-interactive
npx eas-cli@latest workflow:validate .eas/workflows/persona-swarm.yml --non-interactive
```

Check: both pass. Fix and repeat until they do. Then start one run of the `main` task:

```sh
npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=5 --non-interactive
```

`workflow:run` uploads the whole app folder, including uncommitted and
untracked files. `max_minutes` limits only the simulator minutes, not the
build.

Check: the command prints a link to the run on expo.dev. Keep it. Do not wait
for the run to finish; the first run also builds the app.

To read the results when the run has ended (or at any time, for the personas
that have finished):

```sh
node .eas/persona/reports.mjs "<run URL or ID>"          # one line per persona
node .eas/persona/reports.mjs "<run URL or ID>" --full   # also each report
```

It uses the EAS CLI login (or `EXPO_TOKEN`). `eas workflow:logs` does not work
for this: it returns "No logs found" for agent jobs.

## 9. Report

Tell the human, in at most six lines:

- the run URL from step 8;
- the files you added or changed (`.eas/persona/`, two workflows, `personas/`,
  `eas.json`, and the app config if step 2 changed it);
- the tasks you wrote (ID and goal) and whether a test account is still needed;
- any `cli.appVersionSource` or bundle identifier you added;
- where results appear: `node .eas/persona/reports.mjs <run URL>`, or on the
  run page, the **Personas** doc and the `drive` job inside each
  `persona_<name>` job (for example `persona_first_timer`);
- how to run again, or run another task:
  `npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=15 -F task=<task id>`.

Offer to commit the new files on a branch. Do not commit without a yes.
Remove the temporary clone: `rm -rf "${TMPDIR:-/tmp}/persona-swarm-src"`.
