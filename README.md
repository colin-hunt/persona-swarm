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
2. Each persona job runs `.eas/persona/drive.mjs`: it builds the persona's
   prompt, starts its own simulator session, and runs Claude Code headless to
   drive the app through [agent-device](https://docs.expo.dev/agents/agent-device/).
3. The **Personas** doc on the run page lists each persona's outcome, its
   most important finding in one sentence, a link to its simulator session
   (with the screen recording), and a link to its run, whose artifact holds
   the full report, screenshots and agent log.

## What a run costs

Each persona uses one EAS job, the active minutes of one Expo Simulators
session (it stops when the drive ends), and usage of your Claude subscription.
`max_minutes` (1 to 40, default 40) caps each session and each agent, so five
personas at `max_minutes=15` use at most 75 simulator minutes. The agents share
one Claude subscription, so its rate limits apply. A run also uses the
fingerprint and the build or repack. Your plan's concurrency decides how many
personas run at once; the others wait in the queue.
[Expo Simulators usage and billing](https://docs.expo.dev/eas/simulators/reference/usage-and-billing/)

## Set up an Expo app

Follow [SETUP.md](SETUP.md): copy the files into your app, add an iOS
simulator build profile, have the agent write your app's description and main
task from its code, and add `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`
to the EAS `preview` environment. This repository ships no app description or
task: a run stops at its first job until your app has its own. Monorepos are not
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
2. In `.eas/workflows/persona-swarm.yml`, copy a persona job, give it a new job
   ID and set `with.persona` to the file's id.
3. In the same file, add the job ID to `summary.after`, and a table row for
   it in the **Personas** doc.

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
