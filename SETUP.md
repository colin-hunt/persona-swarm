# Set up Persona Swarm in your Expo app

Each run builds your app for the iOS simulator, then gives one task to five
personas. Each persona is an Expo agent job: Claude Code drives your app on
its own Expo Simulators session. You get a report per persona: where it hesitated, how it
recovered, and whether it reached the goal.

You need:

- An Expo account with Expo Simulators access (a paid plan), and the Owner or
  Admin role on it. Sign in with `npx eas-cli@latest login`.
- Agent Sessions on that account. It is a private beta that Expo turns on for
  one account at a time: request access from Expo support.
- An Expo app with its dependencies installed (for example `npm install`)
  and an EAS project on that account. If `app.json` has no
  `extra.eas.projectId`, run `npx eas-cli@latest init` and choose that account.
  Then `npx eas-cli@latest simulator:availability` says it is enabled.
- Read access to https://github.com/colin-hunt/persona-swarm.
- A Claude subscription that includes Claude Code.

Run every command below from your app's folder (the one with `app.json`).

## 1. Copy the files into your app

```sh
SRC=$(mktemp -d)
git clone --depth 1 https://github.com/colin-hunt/persona-swarm.git "$SRC"
mkdir -p .eas/workflows
cp -R "$SRC/.eas/persona" .eas/
cp "$SRC/.eas/workflows/persona-swarm.yml" .eas/workflows/
cp -R "$SRC/personas" "$SRC/tasks" .
rm -rf "$SRC"
```

Keep these paths: the workflows refer to them.

## 2. Add an iOS simulator build profile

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
`ios.bundleIdentifier`, add one, for example `"bundleIdentifier": "com.yourname.yourapp"`
under `expo.ios`.

If your app needs environment variables to build or run, put them in the EAS
`preview` environment.

## 3. Write the app description and the main task

Agent: write these files yourself, from the app's code and its screens. Ask
the human only what you cannot find out, such as which flow matters most to
them. The run stops with an error if either file is missing.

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

## 4. Connect Claude Code to your Expo account

The agent jobs use the Claude Code connection of the Expo account that owns
the project; no token goes into the project or its environment variables.

A person with the Owner or Admin role opens
`https://expo.dev/accounts/<account>/settings/connections` and looks at
Claude Code. If it is not connected, connect it and sign in to Claude when it
asks. If it is connected, skip this step, even if it is marked invalid: invalid
can mean only that its access token expired (the token lasts about 8 hours),
and the next agent job can renew it. Try one run (step 5) before you reconnect.
An agent cannot do this step.

## 5. Run it

```sh
npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml
```

It prints a link to the run on expo.dev. The first run builds the app (about
15 minutes); later runs reuse the build while the native code is the same.

Each persona may use 15 simulator minutes and 5 sandbox minutes (the agent
job's budget in `.eas/workflows/persona-swarm.yml`), so a run uses at most 75
simulator minutes. To run another
task, add `-F task=<file name without .yaml>`.

## 6. Read the results

On the run page, open **Personas**: one row per persona with its outcome, its
main finding and a link to its simulator session, which has the screen
recording. Open a persona's **Report for** job to read the full report: what
got in the way, step by step.

If a run fails at an agent job's start because Claude rejected the provider
credentials, the Claude Code connection is broken. Agent: ask a person with the
Owner or Admin role on the account to open the page in step 4, remove the
connection, connect it again and sign in to Claude. When they say it is done,
run step 5 again.

To add a persona or a task, see the [README](README.md).
