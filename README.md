# Persona Swarm

Tell your agent: "Set up persona swarm in this app by following https://github.com/colin-hunt/persona-swarm/blob/main/SETUP.md"

Persona Swarm runs usability tests of an Expo app on cloud iOS simulators. A run
gives one task (what to try, such as signing up) to every persona (who is
trying: their habits, what they know, how patient they are). Each persona is an
AI agent that uses the app as that person and reports where it expected
something different, how it recovered, and whether it reached the goal.

It is one [EAS Workflow](https://docs.expo.dev/eas/workflows/introduction/).
Each persona runs as an agent job (`type: agent`) of
[Expo Agent Sessions](https://docs.expo.dev/preview/agent-sessions/introduction/),
with Claude Code as the agent. Agent Sessions is a private beta: Expo turns it
on for one account at a time, when you ask Expo support.

## How a run works

1. EAS fingerprints the app and looks for a `preview-simulator` iOS build with
   the same native code. It repacks that build with the current JavaScript, or
   makes a new build.
2. The **Prompts** job runs `.eas/persona/build-prompt.mjs`. It makes one
   prompt per persona from `.eas/persona/prompt.md`, the persona file, the
   task file and `personas/_app.yaml`.
3. One agent job per persona gives its prompt to Claude Code. The agent starts
   its own Expo Simulators session with the build, and uses the app through the
   Expo MCP tools: screenshots, taps, typing and scrolls.
4. At the end, the agent writes the persona's report. It starts a short Linux
   [sandbox](https://docs.expo.dev/preview/agent-sessions/sandboxes-and-results/)
   and uploads the report from it as the sandbox artifact `persona-report`.
5. A **Report for** job per persona downloads that artifact with the
   `eas/download_sandbox_artifact` step and prints the full report.
6. The **Personas** job puts one row per persona on the run page: the outcome,
   the main finding in one sentence, and a link to the simulator session, which
   has the screen recording. If an agent uploaded no report, its row says
   `no-report`, and its agent job log says why.

## Files

| Path | What it is |
| --- | --- |
| `.eas/workflows/persona-swarm.yml` | The workflow. Two jobs per persona, plus the build jobs and the **Personas** doc. |
| `.eas/persona/prompt.md` | The instructions every persona's agent gets: how to drive, what to record, the report format. |
| `.eas/persona/build-prompt.mjs` | Makes each persona's prompt, and adds how to use the simulator and how to save the report. |
| `.eas/persona/read-report.mjs` | Reads a downloaded report and sets the outputs for the **Personas** doc. |
| `personas/*.yaml` | The five personas. [Schema](personas/_SCHEMA.md). |
| `personas/_app.yaml` | What your app is for and its main features. Your agent writes it at setup. |
| `tasks/*.yaml` | The tasks. Your agent writes `tasks/main.yaml` at setup. [Schema](tasks/_SCHEMA.md). |

## What a run costs

- EAS Workflows jobs: the fingerprint, the build or repack, the **Prompts**
  job, and per persona a **Report for** job of a few seconds.
- Expo Simulators: per persona, the active minutes of one session. The agent
  job's [budget](https://docs.expo.dev/preview/agent-sessions/budgets/) in
  `.eas/workflows/persona-swarm.yml` allows each persona 15 simulator minutes,
  so five personas use at most 75.
  [Usage and billing](https://docs.expo.dev/eas/simulators/reference/usage-and-billing/).
- Agent and sandbox minutes: each agent runs for at most 25 minutes and may use
  5 sandbox minutes. These minutes are free during the beta. Expo says it will
  charge them at the EAS Workflows price per minute from 2027.
- Claude: every agent uses the Claude subscription that is connected to your
  Expo account, so that subscription's usage and rate limits apply. The budget
  does not limit it.

Your plan's concurrency decides how many personas run at once. The others wait
in the queue.

## Set up an Expo app

Follow [SETUP.md](SETUP.md). It also tells you what to remove if your app has
an older Persona Swarm (`drive.sh`, `persona-run.yml`, a
`CLAUDE_CODE_OAUTH_TOKEN` variable). Monorepos are not tested yet.

## Add a task

1. Add `tasks/<id>.yaml` following [the schema](tasks/_SCHEMA.md): a `label`, a
   `goal` in the user's words, a `done_when` the agent can see on screen, and
   `start`.
2. Use `start: fresh` for what a new user does, such as sign-up. Use
   `start: signed-in` for what needs an account: the agent first signs in to the
   test account in `PERSONA_TEST_USERNAME` and `PERSONA_TEST_PASSWORD` (EAS
   `preview` environment). The password goes into the agent's prompt, so use an
   account made only for these tests. All personas use this one account at the
   same time, so a task that changes data can change what the others see.
3. Run it with `-F task=<id>`. One run tries one task with every persona.

## Add or remove a persona

The workflow has two jobs per persona, so a change to `personas/` also needs a
change to `.eas/workflows/persona-swarm.yml`.

To add one:

1. Add `personas/<id>.yaml` following [the schema](personas/_SCHEMA.md).
   Describe the person, not a task.
2. In the workflow, copy one persona's two jobs (for example `skeptic` and
   `skeptic_report`). Name them after the file's id with underscores for
   dashes: the **Prompts** job sets one output per file in `personas/` by that
   name. Change every `skeptic` in the copy.
3. In the same file, add the persona's prompt to `prompts.outputs`, both job
   IDs to `summary.after`, and a table row to the **Personas** doc.

To remove one, delete its file, its two jobs, its line in `prompts.outputs`,
its two lines in `summary.after` and its row in the doc. An agent job with an
empty prompt fails.

## Sample results

Run of 2026-12-15 on [colin-hunt/expo-demo](https://github.com/colin-hunt/expo-demo),
a packing-list app, with the task "Make a packing list for my weekend beach trip"
([full results](https://github.com/colin-hunt/expo-demo/pull/152#issuecomment-7742553838)). The new
build took 7 minutes; the five agents ran at the same time and took 2 to 3
minutes each.

| Persona | Result | Finding |
| --- | --- | --- |
| first-timer | `goal-achieved` | Person created a Beach trip in 4 actions and got six suggested packing items without any friction. |
| skeptic | `goal-achieved` | Without account or permissions, the person created a Beach trip in 4 actions and saw 6 suggested items. |
| returning-lapsed | `goal-achieved` | Created a beach trip in 4 actions; the app suggested 6 items from the tags, but the old trips were gone. |
| power-user | `goal-achieved` | Four taps from empty Trips screen to an open trip with six suggested beach items. |
| low-vision | `abandoned` | No accessible name found the Beach tag, so the trip was created with an empty list and no suggestions. |

The low-vision persona found an accessibility gap: none of the accessibility
names it tried matched the Beach tag, so it could not select the tag and gave
up.
