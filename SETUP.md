# Set up Persona Swarm in your Expo app

Each run builds your app for the iOS simulator, then gives one task to five
personas. Each persona is Claude Code driving your app on its own Expo
Simulators session. You get a report per persona: where it hesitated, how it
recovered, and whether it reached the goal.

You need:

- An Expo account with Expo Simulators access (a paid plan), and the
  Developer role or higher on it. Sign in with `npx eas-cli@latest login`.
- An Expo app with its dependencies installed (for example `npm install`)
  and an EAS project on that account. If `app.json` has no
  `extra.eas.projectId`, run `npx eas-cli@latest init` and choose that account.
  Then `npx eas-cli@latest simulator:availability` says it is enabled.
- Read access to https://github.com/colin-hunt/persona-swarm.
- A Claude subscription (Pro, Max, Team or Enterprise) and Claude Code on your
  computer, for `claude setup-token`.

Run every command below from your app's folder (the one with `app.json`).

## 1. Copy the files into your app

```sh
SRC=$(mktemp -d)
git clone --depth 1 https://github.com/colin-hunt/persona-swarm.git "$SRC"
mkdir -p .eas/workflows
cp -R "$SRC/.eas/persona" .eas/
cp "$SRC/.eas/workflows/persona-swarm.yml" "$SRC/.eas/workflows/persona-run.yml" .eas/workflows/
cp -R "$SRC/personas" "$SRC/tasks" .
printf '\n.env.eas-simulator\nagent-output/\n' >> .gitignore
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

## 4. Give the runs your Claude subscription

Skip this step if the token is already set:

```sh
npx eas-cli@latest env:list --environment preview --scope project | grep CLAUDE_CODE_OAUTH_TOKEN
npx eas-cli@latest env:list --environment preview --scope account | grep CLAUDE_CODE_OAUTH_TOKEN
```

Otherwise:

```sh
claude setup-token
```

It opens a browser to sign in, then prints a token. Copy it, then:

```sh
npx eas-cli@latest env:set --environment preview --name CLAUDE_CODE_OAUTH_TOKEN --type string --visibility secret
```

Paste the token when it asks for the value. Each persona's agent can read every
variable in the `preview` environment, so keep no other secrets there.

## 5. Run it

```sh
npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=10
```

It prints a link to the run on expo.dev. The first run builds the app (about
15 minutes); later runs reuse the build while the native code is the same.

`max_minutes` caps each persona's simulator session (1 to 40), so five personas
at `max_minutes=10` use at most 50 simulator minutes. To run another task, add
`-F task=<file name without .yaml>`.

## 6. Read the results

On the run page, open **Personas**: it shows each persona's outcome and
main finding. Each persona's artifact has its full report, screenshots and
agent log.

To add a persona or a task, see the [README](README.md).
