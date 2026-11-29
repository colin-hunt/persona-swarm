# Persona Swarm

Tell your agent: "Set up persona swarm in this app by following https://github.com/colin-hunt/persona-swarm/blob/main/SETUP.md"

Persona Swarm runs usability tests of an Expo app on cloud iOS simulators. A run
gives one task (what to try, such as signing up) to every persona (who is
trying: their habits, what they know, how patient they are). Each persona is an
agent that drives the app and reports where it expected something different,
how it recovered, and whether it reached the goal.

## How a run works

1. EAS fingerprints the app and looks for a matching `preview-simulator` build.
   It repacks that build with the current JavaScript, or builds a new one.
2. Each persona job renders its prompt with `.eas/persona/render.mjs` and starts
   an agent with its own simulator session.
3. The **Personas** doc lists the build and each persona job's status.

Each agent job's log holds its outcome, report and session ID. To print them
all, run `node .eas/persona/reports.mjs <run URL> --full`.

## What a run costs

Each persona uses one EAS agent job and the active minutes of one EAS Simulator
session, which stops when the drive ends. `max_minutes` (1 to 40, default 40)
caps each session, so five personas at `max_minutes=15` request at most 75
minutes. A run also uses one small job per persona to render its prompt, plus
the fingerprint and the build or repack. Account concurrency decides how many
personas run at once.
[Expo Simulators usage and billing](https://docs.expo.dev/eas/simulators/reference/usage-and-billing/)

## Set up an Expo app

[SETUP.md](SETUP.md) is the full procedure. In short:

1. The app needs an EAS project on an account with Expo Simulators access and a
   Claude connection. The agent jobs use that connection (`agent_kind:
   claude-code`) and need no workflow secrets. The connection can expire; then
   delete it and connect Claude again in the account settings on expo.dev.
   `node .eas/persona/check-claude.mjs <account>` checks it.
2. Add an iOS simulator build profile to `eas.json`
   (`node .eas/persona/merge-eas-json.mjs` does this):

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

   Put any variables the app needs to build or run in the EAS `preview`
   environment, and keep app config inputs the same for the fingerprint, build
   and repack so they resolve the same app variant.
3. Copy [`.eas/persona/`](.eas/persona/), [`.eas/workflows/`](.eas/workflows/),
   [`personas/`](personas/) and [`tasks/`](tasks/) into the app, keeping their
   paths. Optionally copy [`test/`](test/) and run `node --test`.
4. Write the app's purpose and vocabulary in `personas/_app.yaml` and its main
   task in `tasks/main.yaml`. Blind personas get no briefing, briefed personas
   get the purpose, and expert personas get the purpose and vocabulary. `notes`
   never reach the agent.
5. Start a run from the app root:

   ```sh
   npx eas-cli@latest workflow:run .eas/workflows/persona-swarm.yml -F max_minutes=15 --wait
   ```

`check-claude.mjs` and `reports.mjs` call Expo's GraphQL API with undocumented
fields that can change. They use `EXPO_TOKEN`, or else the EAS CLI login in
`~/.expo/state.json`. Monorepos are not tested yet.

## Add a task

1. Add `tasks/<id>.yaml` following [the schema](tasks/_SCHEMA.md): a `goal` in
   the user's words, a `done_when` the agent can see on screen, and `start`.
2. Use `start: fresh` for what a new user does, such as sign-up. Use
   `start: signed-in` for what needs an account: the agent first signs in to the
   test account in `PERSONA_TEST_USERNAME` and `PERSONA_TEST_PASSWORD` (EAS
   `preview` environment). The password reaches the agent's prompt, so use an
   account made only for these tests.
3. Run it with `-F task=<id>`. One run tries one task with every persona.

## Add a persona

1. Add `personas/<id>.yaml` following [the schema](personas/_SCHEMA.md).
   Describe the person, not a task.
2. In `.eas/workflows/persona-swarm.yml`, copy a persona job, give it a new job
   ID and set `with.persona` to the file's id.
3. In the same file, add the job ID to `summary.after` and a row for it in the
   **Personas** doc.

## Sample results

From the original integration run: all five personas on one repacked build,
each with a 15-minute cap. Minutes are active simulator time.

| Persona | Minutes | Result |
| --- | ---: | --- |
| first-timer | 1.08 | `goal-achieved-with-friction` |
| skeptic | 0.88 | `goal-achieved` |
| returning-lapsed | 1.13 | `goal-achieved-with-friction` |
| power-user | 0.96 | `goal-achieved` |
| low-vision | 0.94 | `abandoned` |
