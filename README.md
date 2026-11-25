# Persona Swarm

Tell your agent: "Set up persona swarm in this app by following https://github.com/colin-hunt/persona-swarm/blob/main/SETUP.md"

Persona Swarm runs the same Expo app build through usability tests on cloud
iOS simulators. A run picks one task (what to try, such as signing up or making
a first meal plan) and gives it to every persona (who is trying: their habits,
what they know, how patient they are). Each agent gets the task's goal, the
persona's behaviours, and a budget for how long to keep trying. Its report records where it expected something
different, how it recovered, and whether it reached the goal.

EAS fingerprints the app and looks for a matching `preview-simulator` build.
On a match it repacks that build with the current commit's JavaScript. Otherwise
it builds from scratch. Once the artifact is ready, EAS runs one reusable workflow
per persona. Each gets its own simulator session. The final **Personas** doc
lists the build and every job's status. Look in an agent job's log for its
usability outcome, structured report, and session ID, or run
`node .eas/persona/reports.mjs <run URL> --full` to print every report.

## What a run costs

Each persona uses one EAS agent job and the active minutes of one EAS Simulator
session. With all five personas and `max_minutes=15`, the requested session
caps total 75 minutes. Sessions stop as soon as the drive ends. The workflow also
uses a prompt-rendering job per persona and the shared fingerprint and build or
repack jobs. Available account concurrency determines how many personas run at
once. [Expo Simulators usage and billing](https://docs.expo.dev/eas/simulators/reference/usage-and-billing/)

`max_minutes` accepts whole minutes from 1 to 40 and defaults to 40. It sets
the cap requested when the agent starts its session. The agent job also has a
fixed 40-minute simulator budget.

## Set up an Expo app

1. If the app is new to EAS, run `npx eas-cli@latest init` and
   `npx eas-cli@latest build:configure` from the app root. Use an account with
   Expo Simulators access and connect Claude on the EAS account that owns the
   project. These workflows use EAS's built-in
   `agent` job with `agent_kind: claude-code` and the account's Claude
   connection. They require no workflow-specific EAS secrets. For a headless
   CLI invocation, set `EXPO_TOKEN` in the calling environment. The Claude
   connection can expire: it then shows `INVALID` after its `expiresAt` and
   agent jobs cannot use it. An account holds one connection per provider, so
   delete the expired one and connect Claude again in the account settings on
   expo.dev. [SETUP.md](SETUP.md) step 7 checks it.

   `check-claude.mjs` and `reports.mjs` in `.eas/persona/` call Expo's GraphQL
   API with fields that are not documented and can change. They use
   `EXPO_TOKEN`, or else the EAS CLI login in `~/.expo/state.json`. Monorepos
   are not tested yet.
   [EAS setup](https://docs.expo.dev/eas/workflows/get-started/)
2. Add the `preview-simulator` build profile to your app's `eas.json`. It
   should produce an iOS Simulator build that launches with its own JS bundle.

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

   Configure any variables or secrets your app needs to build or run in the
   EAS `preview` environment. Keep app config inputs consistent between
   fingerprint, build, and repack so they resolve the same app variant.
3. Copy [the renderer and prompt](.eas/persona/) into your app's
   `.eas/persona/` and [both workflow templates](.eas/workflows/) into its
   `.eas/workflows/`. Copy [`personas/`](personas/) to the app root beside
   `eas.json`. The renderer uses Node.js and fetches a pinned YAML parser via
   `npx` when it runs. You can also copy [the tests](test/) to the app root
   and run `node --test`.
4. Replace [`personas/_app.yaml`](personas/_app.yaml) with your app's purpose
   and vocabulary. Copy [`tasks/`](tasks/) to the app root and write
   `tasks/main.yaml` as your app's main task. Blind personas
   receive no app briefing. Briefed personas receive the purpose, and expert
   personas receive the purpose and vocabulary. Author notes stay in the YAML.
5. From the app root, start a manual run and open it in the EAS dashboard.

   ```sh
   npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=15 --wait
   ```

## Add a task

1. Add `tasks/<id>.yaml` using [the schema](tasks/_SCHEMA.md): a `goal` in the
   user's words, a `done_when` the agent can see on screen, and `start`.
2. Use `start: fresh` for what a new user does (sign-up, onboarding). Use
   `start: signed-in` for what needs an account or data (a first meal plan
   after onboarding): the agent signs in to a test account first, as setup.
   Set that account once as `PERSONA_TEST_USERNAME` and
   `PERSONA_TEST_PASSWORD` in the EAS `preview` environment. The password
   reaches the agent's prompt, so use an account made only for these tests.
3. Run it: `npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F task=<id>`.
   One run tries one task with every persona.

## Add a persona

1. Add `personas/<id>.yaml` using [the schema](personas/_SCHEMA.md). Describe
   the person, not a task: the run's task gives the goal.
2. Copy a persona job in `.eas/workflows/persona-swarm.yml`. Give it a unique
   job ID and set `with.persona` to the YAML filename without its extension.
3. In the same file, add the job ID to `sessions.after` and add a row that
   references its status in the **Personas** doc.

## Sample results

All five personas shared one repacked build in the original integration run
using goals written for that app. Each requested a 15-minute cap. The minutes
below are active simulator time.

| Persona | Build route | Minutes | Result |
| --- | --- | ---: | --- |
| first-timer | Repack | 1.08 | `goal-achieved-with-friction` |
| skeptic | Repack | 0.88 | `goal-achieved` |
| returning-lapsed | Repack | 1.13 | `goal-achieved-with-friction` |
| power-user | Repack | 0.96 | `goal-achieved` |
| low-vision | Repack | 0.94 | `abandoned` |
