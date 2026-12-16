# Set up Persona Swarm in your Expo app

Each run builds your app for the iOS simulator, then gives one task to five
personas. Each persona is an
[Expo agent job](https://docs.expo.dev/preview/agent-sessions/introduction/):
Claude Code uses your app on its own Expo Simulators session. You get a report
per persona: where it hesitated, how it recovered, and whether it reached the
goal.

You need:

- An Expo account on a paid plan (Expo Simulators needs one). Sign in with
  `npx eas-cli@latest login`.
- Agent Sessions on that account. It is a private beta that Expo turns on for
  one account at a time: ask Expo support for access.
- A person with the Owner or Admin role on that account, for step 5.
- A Claude subscription that includes Claude Code.
- An Expo app with its dependencies installed (for example `npm install`)
  and an EAS project on that account. If `app.json` has no
  `extra.eas.projectId`, run `npx eas-cli@latest init` and choose that account.
  Then `npx eas-cli@latest simulator:availability` says that it is enabled.

Run every command below from your app's folder (the one with `app.json`).

## 1. Remove an older Persona Swarm

Skip this step if your app has no `.eas/persona` folder.

Older versions ran Claude Code inside a normal EAS job. Remove their files and
their token, which this version does not use:

```sh
rm -f .eas/persona/drive.sh .eas/persona/drive.mjs .eas/persona/render.mjs .eas/workflows/persona-run.yml
npx eas-cli@latest env:list --environment preview --scope project | grep CLAUDE_CODE_OAUTH_TOKEN
npx eas-cli@latest env:list --environment preview --scope account | grep CLAUDE_CODE_OAUTH_TOKEN
```

If a `grep` prints the variable, delete it from that scope (use
`--scope account` for the account one):

```sh
npx eas-cli@latest env:delete --variable-name CLAUDE_CODE_OAUTH_TOKEN --variable-environment preview --scope project
```

Keep your `personas/_app.yaml`, your tasks and your own personas. Step 2 does
not overwrite them. Step 2 replaces `.eas/workflows/persona-swarm.yml`: if you
added persona jobs to it, add them again after step 2.

## 2. Copy the files into your app

```sh
SRC=$(mktemp -d)
git clone --depth 1 https://github.com/colin-hunt/persona-swarm.git "$SRC"
mkdir -p .eas/workflows personas tasks
cp -R "$SRC/.eas/persona" .eas/
cp "$SRC/.eas/workflows/persona-swarm.yml" .eas/workflows/
cp "$SRC/personas/_SCHEMA.md" personas/
cp "$SRC/tasks/_SCHEMA.md" tasks/
for f in "$SRC"/personas/*.yaml; do
  [ -e "personas/${f##*/}" ] || cp "$f" personas/
done
rm -rf "$SRC"
```

The loop copies only the persona files that your app does not have yet. Keep
these paths: the workflow refers to them.

## 3. Add an iOS simulator build profile

Add this profile under `build` in `eas.json`. If you have no `eas.json`, create
it with exactly this:

```json
{
  "build": {
    "preview-simulator": {
      "environment": "preview",
      "ios": { "simulator": true }
    }
  }
}
```

The iOS build also needs a bundle identifier. If `app.json` has no
`ios.bundleIdentifier`, add one under `expo.ios`, for example
`"bundleIdentifier": "com.yourname.yourapp"`.

If your app needs environment variables to build or run, put them in the EAS
`preview` environment.

## 4. Write the app description and the main task

Agent: write these files yourself, from the app's code and its screens. Ask
the human only what you cannot find out, such as which flow matters most to
them. The run stops with an error if either file is missing. If a file is
already there, check it against the app and keep it.

1. Read the app: its screens and routes, tab and button labels, onboarding,
   sign-in, and what a new user sees first.
2. Write `personas/_app.yaml`: what the app is for, and the names of its main
   features, in the words on screen. The [persona schema](personas/_SCHEMA.md#_appyaml)
   has the keys and an example.
3. Write `tasks/main.yaml`: the first thing a new user of this app does, in
   their words, and what is on screen when it is done. The
   [task schema](tasks/_SCHEMA.md) has the keys and an example. Add more tasks
   only if the human asks.
4. Read each `personas/*.yaml`. Delete any line that states something false
   about this app, such as a fact in `knows` about a feature it does not have.
   Write an emptied list as `[]`. Do not add app facts to personas.
5. Show the human both files, so they can correct them.

## 5. Connect Claude Code to your Expo account

The agent jobs use the Claude Code connection of the Expo account that owns
the project. No token goes into the project or its environment variables.

A person with the Owner or Admin role opens
`https://expo.dev/accounts/<account>/settings/connections` and looks at
Claude Code. If it is not connected, they connect it and sign in to Claude
when it asks. If it is connected, skip this step, even if it is marked
invalid: invalid can mean only that its access token expired (the token lasts
about 8 hours), and the next agent job can renew it. Try one run (step 6)
before you reconnect. An agent cannot do this step.

## 6. Run it

```sh
npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml
```

It prints a link to the run on expo.dev. The first run makes a new build
(7 minutes for a small app). Later runs reuse that build while the native code
is the same. Then the five personas run at the same time.

Each persona may use 15 simulator minutes and 5 sandbox minutes (the agent
job's budget in `.eas/workflows/persona-swarm.yml`), so a run uses at most 75
simulator minutes. To run another task, add `-F task=<file name without .yaml>`.

## 7. Read the results

On the run page, open **Personas**: one row per persona with its outcome, its
main finding and a link to its simulator session, which has the screen
recording. Open a persona's **Report for** job to read the full report: what
got in the way, step by step.

If a run fails at an agent job's start because Claude rejected the provider
credentials, the Claude Code connection is broken. Agent: ask a person with the
Owner or Admin role on the account to open the page in step 5, remove the
connection, connect it again and sign in to Claude. When they say it is done,
run step 6 again.

To add or remove a persona or a task, see the [README](README.md).
