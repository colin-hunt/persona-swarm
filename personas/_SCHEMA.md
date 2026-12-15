# Persona format

A persona is one YAML file in this folder. For example, `first-timer.yaml`
runs as `first-timer`. Use lowercase letters, digits, and dashes for IDs.
Start each ID with a letter or digit.

`.eas/persona/build-prompt.mjs` builds the persona's prompt. Each
field should affect a decision the persona makes or how they describe it.
Use the persona's own words for their assumptions. What the persona tries
to do comes from a task in `tasks/` (see [tasks/_SCHEMA.md](../tasks/_SCHEMA.md)),
so the same person can run every test.

## Keys

| Key | Type | What it controls |
| --- | --- | --- |
| `label` | string | The persona's name in reports. |
| `knowledge_level` | `blind` \| `briefed` \| `expert` | What the persona is told about the app (below). |
| `knows` | list | Facts about the app the persona was told, in their own words. Must be empty for `blind`. Leave a feature out to test whether it is found; put it in to test whether it is usable. |
| `believes` | list | Assumptions they bring, which may be wrong, usually habits from other apps. Each contradiction on screen is a finding. |
| `tech_literacy` | `low` \| `medium` \| `high` | How they behave when stuck (below). |
| `reading` | `skips` \| `skims` \| `reads` | How they treat text on screen (below). |
| `patience.actions` | integer | Most actions before they give up. |
| `patience.dead_ends` | integer | Give up after this many actions in a row with no progress. |
| `never` | list | Things they refuse to do, as actions: "create an account". If the app requires one, the run ends as `wall`. |
| `voice` | string | How they talk in the report's quotes. |
| `perceives` | `screen` \| `names` | Optional, default `screen`. `names`: they find controls only by their accessibility name, and an unnamed control does not exist for them. The Expo MCP tools cannot list a screen's elements, so the agent checks the names this person would expect, one at a time. |
| `device_context` | list | Optional. Conditions to hold during the run, such as "one-handed". |
| `notes` | string | Optional. Why this persona exists, for the person choosing which to run. Never sent to the agent. |

## _app.yaml

`_app.yaml` describes your app. Each app writes its own from its code and
screens.

| Key | Type | What it controls |
| --- | --- | --- |
| `purpose` | string | One sentence on what the app is for, as a user would say it. |
| `vocabulary` | string | A short list of the main features, in the words on screen. |

For example, for a meal-planning app:

```yaml
purpose: >-
  An app that plans a week of meals and makes the grocery list for them.

vocabulary: |
  - Plan shows this week's meals, one row per day.
  - Generate fills the empty days with recipes.
  - Groceries lists what the planned meals need.
```

## knowledge_level

`build-prompt.mjs` selects the app briefing from `_app.yaml` by knowledge level.

| Level | The agent is told |
| --- | --- |
| `blind` | Nothing. |
| `briefed` | `purpose`: one sentence on what the app is for. |
| `expert` | `purpose` and `vocabulary`, the app's features and their names. |

Briefed and expert personas also receive any prior experience listed in
`knows`. Keep `knows` empty for blind personas and keep app facts out of their
other fields. `build-prompt.mjs` omits `notes` at every level.

## tech_literacy

- `low`: does not guess. Taps only what plainly says what it does. Reads an
  unexpected screen as "I broke it". Does not go back to recover or retry an
  error.
- `medium`: tries one alternative when blocked, uses back and the tab bar to
  recover, tolerates one unexplained screen.
- `high`: probes systematically, looks for settings, recognises conventions
  from other apps, recovers from most dead ends.

## reading

- `skips`: dismisses onboarding, dialogs and permission explanations unread.
  Acts on icons and position.
- `skims`: reads headings and button labels only.
- `reads`: reads everything before tapping.
