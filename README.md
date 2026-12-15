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
2. One job runs `.eas/persona/build-prompt.mjs`, which builds each persona's
   prompt from the persona, the task and `prompt.md`. An
   [agent job](https://docs.expo.dev/preview/agent-sessions/introduction/)
   (`type: agent`) gives it to Claude Code, which starts its own simulator
   session and drives the app through the Expo MCP tools.
3. At the end, the agent writes the persona's report (its outcome, its most
   important finding and its simulator session, with the screen recording) and
   uploads it from a short Linux sandbox as the
   [sandbox artifact](https://docs.expo.dev/preview/agent-sessions/sandboxes-and-results/)
   `persona-report`.
4. A **Report for** job per persona downloads that artifact with
   `eas/download_sandbox_artifact`, prints the report and passes the outcome,
   finding and session link to the **Personas** doc on the run page.

## What a run costs

A run uses one short EAS job for the prompts. Each persona uses one short EAS
job for its report, one agent job, the active minutes of one Expo Simulators
session, a few minutes of one sandbox, and usage of the Claude subscription
connected to your Expo account. The agent job's
[budget](https://docs.expo.dev/preview/agent-sessions/budgets/) in
`.eas/workflows/persona-swarm.yml` allows 15 simulator minutes, 5 sandbox
minutes and no builds, and the agent runs for at most 25 minutes, so five
personas use at most 75 simulator minutes. The agents share one Claude
subscription, so its rate limits apply. Agent and sandbox minutes are free
during the Agent Sessions beta. A run also uses the fingerprint and the build or
repack. Your plan's concurrency decides how many personas run at once; the
others wait in the queue.
[Expo Simulators usage and billing](https://docs.expo.dev/eas/simulators/reference/usage-and-billing/)

## Set up an Expo app

Follow [SETUP.md](SETUP.md): get Agent Sessions on your Expo account, connect
Claude Code to it, copy the files into your app, add an iOS simulator build
profile, and have the agent write your app's description and main task from its
code. Monorepos are not
tested yet.

## Add a task

1. Add `tasks/<id>.yaml` following [the schema](tasks/_SCHEMA.md): a `label`, a
   `goal` in the user's words, a `done_when` the agent can see on screen, and
   `start`.
2. Use `start: fresh` for what a new user does, such as sign-up. Use
   `start: signed-in` for what needs an account: the agent first signs in to the
   test account in `PERSONA_TEST_USERNAME` and `PERSONA_TEST_PASSWORD` (EAS
   `preview` environment). The password reaches the agent's prompt, so use an
   account made only for these tests.
3. Run it with `-F task=<id>`. One run tries one task with every persona.

## Add a persona

1. Add `personas/<id>.yaml` following [the schema](personas/_SCHEMA.md).
   Describe the person, not a task.
2. In `.eas/workflows/persona-swarm.yml`, copy one persona's two jobs (for
   example `skeptic` and `skeptic_report`). Name them after the file's id with
   underscores for dashes: the prompts job sets one output per file in
   `personas/` by that name. Change every `skeptic` in the copy.
3. In the same file, add the persona's prompt to `prompts.outputs`, both job
   IDs to `summary.after`, and a table row to the **Personas** doc.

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
