# Task format

A task is one test that any persona can run: what they try to do, and how the
run judges whether they did it. A task is one YAML file in this folder; for
example, `sign-up.yaml` runs as `-F task=sign-up`. A run with no `task` input
runs `main`. IDs use lowercase letters, digits and dashes.

Personas say who is using the app; tasks say what they came to do. The same
five personas run every task, so you can compare one task across people, or
one person across tasks.

## Keys

| Key | Type | What it controls |
| --- | --- | --- |
| `label` | string | The task's name, for people choosing which to run. |
| `goal` | string | What the person came to do, in their words. No feature or screen names: "Plan what I'll eat this week", not "Tap Generate on the Meal Plan tab". |
| `done_when` | string | What is on screen when the goal is reached. The agent judges the outcome by it; the person does not know it. |
| `start` | `fresh` \| `signed-in` | The app's state when the drive starts (below). |
| `notes` | string | Optional. Why this task exists. Never sent to the agent. |

For example, for a meal-planning app:

```yaml
label: Plan a first week
start: fresh
goal: "Plan what I'll eat this week"
done_when: >-
  A week of meals is on screen, with a meal on at least five days.
```

Each app writes its own `tasks/main.yaml` from its code and screens; the run
stops if the task is missing.

## start

- `fresh`: a new install, as a new user sees it. Use it for sign-up,
  onboarding and anything a new user does first.
- `signed-in`: the agent first signs in to a test account, as setup that the
  run does not count, then drives as the persona. Use it for anything that
  needs an account or existing data, such as "generate my first meal plan"
  after onboarding.

A signed-in task needs a test account, set as two variables in the EAS
`preview` environment:

```sh
npx eas-cli@latest env:set --environment preview --name PERSONA_TEST_USERNAME --type string --value "<username>" --visibility sensitive
npx eas-cli@latest env:set --environment preview --name PERSONA_TEST_PASSWORD --type string --visibility secret
```

The second command asks for the password. The password is in the agent's prompt, so it can appear in the job's log for
anyone with access to the project. Use an account that only exists for these
tests, with data you can lose. Every run shares it, so a task that changes
data (such as deleting a list) changes it for the next run.
