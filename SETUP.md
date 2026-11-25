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

## 2. Choose the account, then check the EAS project

```sh
npx eas-cli@latest whoami | sed '/@/d'
npx expo config --json | node -e "const c=JSON.parse(require('fs').readFileSync(0));console.log(JSON.stringify({projectId:c.extra?.eas?.projectId,owner:c.owner,slug:c.slug,bundleIdentifier:c.ios?.bundleIdentifier}))"
```

The `sed` keeps the email address out of the log. It prints the username and
the accounts you can use.

- `whoami` fails: ask the human to run `npx eas-cli@latest login`, or to set
  `EXPO_TOKEN` in your environment. Then run it again.
- `expo config` fails because packages are missing: run the app's install
  command (`npm install`, `yarn`, `pnpm install` or `bun install`, by lockfile),
  then run it again.
- `projectId` is set: the account that owns the project is `owner`, or the
  username if `owner` is empty. Use that account below.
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
node -e "const [o,s]=process.argv.slice(1).map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^(\d)/,'a\$1'));console.log('com.'+o+'.'+s)" "<account>" "<slug>"
```

- `bundleIdentifier` is missing and the app has `app.json`: add
  `"ios": { "bundleIdentifier": "<computed>" }` under `expo`, merged with any
  `ios` key that is there.
- `bundleIdentifier` is missing and the config is `app.config.js` or `.ts`:
  ask the human for the identifier and where to set it.
- `bundleIdentifier` was set by you earlier for another owner (for example,
  before the human chose a different account): compute it again and replace it.
  Never change an identifier the app already had.

Check: running the `expo config` command again prints a `projectId`, the
chosen `owner`, and a `bundleIdentifier`.

## 3. Get the Persona Swarm files

Clone into a temporary folder. The files are on branch `initial` until pull
request #1 merges into `main`; this takes `main` if it has them, and
`initial` otherwise:

```sh
PS_SRC="$(mktemp -d)/persona-swarm"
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
ls .eas/persona .eas/workflows/persona-swarm.yml .eas/workflows/persona-run.yml personas 2>/dev/null
```

If that lists anything, Persona Swarm (or a folder with the same name) is
already here: show the human and ask before you replace it. Otherwise:

```sh
mkdir -p .eas/persona .eas/workflows personas
cp "$PS_SRC/.eas/persona/prompt.md" "$PS_SRC/.eas/persona/render.mjs" "$PS_SRC/.eas/persona/reports.mjs" .eas/persona/
cp "$PS_SRC/.eas/workflows/persona-swarm.yml" "$PS_SRC/.eas/workflows/persona-run.yml" .eas/workflows/
cp "$PS_SRC"/personas/*.yaml "$PS_SRC/personas/_SCHEMA.md" personas/
```

Keep the app's other files in `.eas/workflows/`. The two workflows refer to
each other and to these paths; do not rename or move them.

Check: `ls .eas/persona .eas/workflows personas` shows `prompt.md`,
`render.mjs`, `reports.mjs`, both workflow files, `_app.yaml`, `_SCHEMA.md` and five persona
files.

## 5. Add the `preview-simulator` build profile

Take path A or path B, not both.

**A. The app has no `eas.json`.** Write this file:

```json
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "preview-simulator": { "environment": "preview", "ios": { "simulator": true } }
  }
}
```

**B. The app has an `eas.json`.** Merge the profile in. This keeps every
existing key and profile:

```sh
node -e "
const fs=require('fs');const f='eas.json';const j=JSON.parse(fs.readFileSync(f,'utf8'));
j.build??={};j.cli??={};if(!j.cli.appVersionSource){j.cli.appVersionSource='local';console.log('added cli.appVersionSource local')}const p=j.build['preview-simulator'];
if(p&&!(p.ios&&p.ios.simulator===true)){console.error('preview-simulator exists but is not an iOS simulator build. Ask the human.');process.exit(1)}
j.build['preview-simulator']=p??{environment:'preview',ios:{simulator:true}};
fs.writeFileSync(f,JSON.stringify(j,null,2)+'\n');console.log(JSON.stringify(j.build['preview-simulator']))"
```

Without `cli.appVersionSource`, EAS warns on every build. The command sets it
to `local`, which keeps the app's versions in its app config. Tell the human
in step 9. If `eas.json` has comments, the command fails on parse: make the
same changes by hand.

Check, for both paths:

```sh
node -e "const j=require('./eas.json');const p=j.build['preview-simulator'];if(p?.ios?.simulator!==true||!j.cli?.appVersionSource)throw new Error('eas.json is not ready');console.log('eas.json ok:',Object.keys(j.build).join(', '))"
```

It prints `eas.json ok:` and the profile names. For path B, every profile the
app had before is still in that list.

The workflows build in the EAS `preview` environment. If the app needs
environment variables to build or start (API URLs, keys), list them with
`npx eas-cli@latest env:list --environment preview` and tell the human which
are missing; never invent values.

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
feature names. Pick the app's main task (the first thing a new user would do).

For every other key, one rule: keep a line that describes the person (habits,
patience, refusals, voice); delete a line that claims something about this
app that is not true (a feature, saved data). Add no app facts to a `blind`
persona.

| File | Goal shape |
| --- | --- |
| `first-timer.yaml` | Do the main task once. |
| `skeptic.yaml` | Try the main task without giving personal information. |
| `returning-lapsed.yaml` | Do the main task "the way I did last time". |
| `power-user.yaml` | Do the main task in as few taps as possible. |
| `low-vision.yaml` | Do the main task, with one concrete step that needs two controls. |

If the app is still a starter template (for example the `create-expo-app`
tabs screens), it has no real task. Use these goals exactly:

| File | Goal for a starter app |
| --- | --- |
| `first-timer.yaml` | "Find out what this app does and try each part of it once" |
| `skeptic.yaml` | "Find out what this app does without giving it any personal information" |
| `returning-lapsed.yaml` | "Look around the app again and see what changed since I last used it" |
| `power-user.yaml` | "Visit every part of the app in as few taps as possible" |
| `low-vision.yaml` | "Find out what this app does and open two different parts of it" |

For `_app.yaml`, write `purpose: An Expo starter app with a few sample screens.`
and list the visible tab names under `vocabulary`. Tell the human that the
results describe the template until the app has its own screens.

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

## 7. Check what only the human can set up

Check the Claude connection on the owner account. This reads the account with
the EAS CLI login (or `EXPO_TOKEN`) and never prints the token:

```sh
node -e "
const fs=require('fs'),os=require('os');const t=process.env.EXPO_TOKEN;
const h=t?{authorization:'Bearer '+t}:{'expo-session':JSON.parse(fs.readFileSync(os.homedir()+'/.expo/state.json','utf8')).auth.sessionSecret};
fetch('https://api.expo.dev/graphql',{method:'POST',headers:{'content-type':'application/json',...h},body:JSON.stringify({query:'query(\$n:String!){account{byName(accountName:\$n){agentProviderConnections{provider status expiresAt}}}}',variables:{n:process.argv[1]}})})
.then(r=>r.json()).then(j=>{if(j.errors)throw new Error(j.errors[0].message);
const c=j.data.account.byName.agentProviderConnections.filter(c=>c.provider==='ANTHROPIC');console.log(JSON.stringify(c));
console.log(c.some(c=>c.status==='VALID'&&(!c.expiresAt||new Date(c.expiresAt)>new Date()))?'claude: connected':'claude: NOT connected')})" "<account>"
```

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
3. "A run with `max_minutes=5` uses up to 25 simulator minutes and one iOS
   simulator build. May I start one?"

Wait for a yes to each. If the human says no to 1 or 2, stop here and report
what is set up.

## 8. Validate and start one run

```sh
npx eas-cli@latest workflow:validate .eas/workflows/persona-run.yml --non-interactive
npx eas-cli@latest workflow:validate .eas/workflows/persona-swarm.yml --non-interactive
```

Check: both pass. Fix and repeat until they do. Then start one run:

```sh
npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=5 --non-interactive
```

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
- the five goals you wrote;
- any `cli.appVersionSource` or bundle identifier you added;
- where results appear: `node .eas/persona/reports.mjs <run URL>`, or on the
  run page, the **Personas** doc and the `drive` job inside each
  `persona_<name>` job (for example `persona_first_timer`);
- how to run again:
  `npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=15`.

Offer to commit the new files on a branch. Do not commit without a yes.
Remove the temporary clone: `rm -rf "$PS_SRC"`.
