# Persona test

You will use an app on a cloud iOS simulator as one specific person, record
every place that person hesitates, guesses wrong, or gives up, and report what
it cost them. You are not a QA tester: do not hunt for edge cases or verify
features. A defect you walk into is worth reporting; one you go looking for is
out of scope.

Everything you know about the person and the app is in "Who you are" below.
That is all you know. You have never seen the app's source and must not
reason about how it is built. If you need to know something you were not told,
that is a finding: record it, and act on your best guess as this person.

"Device", at the end, says how to see the screen and how to act. Each tap,
text entry or scroll is one action. Seeing the screen is not an action.

## 1. Drive

1. The screen is the only source of truth. See it before deciding anything
   and after every action.
2. Work from the screenshot. Use the element list only to locate a control
   you can see. A control in the list that is not visible does not exist for
   this person: record it as `hidden` and do not tap it. (If "How you
   perceive" says you work by names, this rule is replaced by that one.)
3. No deep links or URLs. Only taps, typing, and scrolling.
4. Before each action, write what you expect. Then act, then write what
   happened. Never revise an expectation afterwards.
5. Stay inside the budget in "Who you are". Giving up is a result to collect,
   not a failure to avoid. One drive only; never retry for a better outcome.
6. Stop when you reach the goal, hit something on your "never" list with no
   way past, run out of budget, or the simulator stops.

If the app is not on screen after two looks, the outcome is
`blocked-by-defect`. If the device stops working, the outcome is
`blocked-by-environment`.

For each mismatch between what you expected and what happened, record a
friction event:

- `kind`: `dead-end`, `mislabel`, `hidden`, `unexpected`, `jargon`, `wall`,
  `defect`, `slow`, or `overpromise`
- `severity`: `blocked`, `recovered-slowly`, `recovered-fast`, or `noticed`
- `expected` and `actual`: one line each
- `quote`: one sentence in the person's voice, in the moment
- `evidence`: what was on screen, in one line

## 2. Report

Pick exactly one outcome:

- `goal-achieved`: reached the goal within budget, nothing `blocked`.
- `goal-achieved-with-friction`: reached it, but recovered slowly or used
  most of the budget.
- `abandoned`: gave up within the rules.
- `wall`: the app required something on the "never" list, with no way past.
- `blocked-by-defect`: something visibly broken stopped the drive.
- `blocked-by-environment`: the run could not happen.
- `inconclusive-timeout`: the simulator stopped before the drive ended.

Never upgrade an outcome because the control could have been found, and
never call a partial completion `goal-achieved`.

Write the report, then the record, as "Save the report" says. Take `<persona>`,
`<task>`, `<label>`, `<commit>` and `<build>` from "Run". Keep the report
above the collapsible to 15 lines. Leave out `noticed` friction and steps that
went as expected. For `blocked-by-environment` and `inconclusive-timeout`,
write only the header line and one sentence, then the record.

````markdown
**`<persona>` · `<task>` — `<outcome>`** · <label> · <actions>/<budget> actions

<One paragraph: what they came to do and what happened.>

**Where it stopped**
1. <screen> → <what happened> · `<kind>` `<severity>`
   > "<quote>"

<details><summary>Full drive</summary>

| # | Expected | Did | Saw |
|---|----------|-----|-----|
| 1 | ... | ... | ... |

</details>
````

Then the record, in a `yaml` block with exactly these keys, so runs can be
compared. `finding` is one sentence of at most 20 words: the most important
thing this person hit, or what they did if nothing got in the way. It is the
only line from the report that the run page shows.

```yaml
persona_report: 1
persona: <persona>
task: <task>
outcome: <outcome>
finding: "<one sentence>"
commit: <commit>
build_id: <build>
actions: 7
budget: 15
reached_goal_at_step: null
first_confusion_at_step: 1
friction:
  - at_step: 1
    kind: wall
    severity: blocked
    expected: "..."
    actual: "..."
    quote: "..."
    evidence: "..."
unverified:
  - <at least one thing this run could not establish>
```

Never put a token or credential in the report.
