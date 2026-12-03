# Set up Persona Swarm in your Expo app

Each run builds your app for the iOS simulator, then gives one task to five
personas. Each persona is Claude Code driving your app on its own Expo
Simulators session. You get a report per persona: where it hesitated, how it
recovered, and whether it reached the goal.

You need:

- An Expo app with an EAS project. If `app.json` has no
  `extra.eas.projectId`, run `npx eas-cli@latest init`.
- An Expo account with Expo Simulators access (a paid plan). Check it with
  `npx eas-cli@latest simulator:availability`.
- A Claude subscription (Pro, Max, Team or Enterprise) and Claude Code on your
  computer, for `claude setup-token`.

Run every command below from your app's folder (the one with `app.json`).

## 1. Copy the files into your app

```sh
git clone --depth 1 https://github.com/colin-hunt/persona-swarm.git /tmp/persona-swarm
mkdir -p .eas/workflows
cp -R /tmp/persona-swarm/.eas/persona .eas/
cp /tmp/persona-swarm/.eas/workflows/persona-swarm.yml /tmp/persona-swarm/.eas/workflows/persona-run.yml .eas/workflows/
cp -R /tmp/persona-swarm/personas /tmp/persona-swarm/tasks .
printf '\n.env.eas-simulator\nagent-output/\n' >> .gitignore
rm -rf /tmp/persona-swarm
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

## 3. Describe your app and its main task

The sample files describe a checklist app. Replace them:

- `personas/_app.yaml`: one sentence on what the app is for, and a few lines
  that name what is on screen. Some personas are told this; others start blind.
- `tasks/main.yaml`: the first thing a new user does, in their words, and what
  is on screen when it is done. [tasks/_SCHEMA.md](tasks/_SCHEMA.md) has the keys.
- Delete `tasks/finish-an-item.yaml`, or rewrite it as a second task.
- In `personas/*.yaml`, delete any line that claims something about the app
  that is not true for yours.

For a new `create-expo-app` app, this `tasks/main.yaml` works:

```yaml
label: Explore the app
start: fresh
goal: "Find out what this app does and try each part of it once"
done_when: >-
  Every tab has been opened at least once.
```

## 4. Give the runs your Claude subscription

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

On the run page, open **Personas**: it shows each persona's report. Each
`Persona <name>` job has that persona's screenshots and agent log in its
artifacts.

To add a persona or a task, see the [README](README.md).
