#!/usr/bin/env bash
set -euo pipefail

# Runs one persona: start a simulator, let Claude Code use the app, report back.

# Inputs from the workflow and the EAS preview environment.
: "${PERSONA:?}" "${TASK:?}" "${BUILD_ID:?}" "${MAX_MINUTES:?}" "${RUN_URL:?}"
: "${APP_ID:?The build or repack job gave no app_identifier.}"
: "${CLAUDE_CODE_OAUTH_TOKEN:?Add CLAUDE_CODE_OAUTH_TOKEN to the EAS preview environment as a secret.}"

EAS='npx --yes eas-cli@latest'
DEVICE="$EAS simulator:exec npx --yes agent-device@latest"
PROMPT=$(mktemp)
LOG=agent-output/agent-log.jsonl
REPORT=agent-output/report.md
mkdir -p agent-output/screens

# 1. Build the instructions from the persona, the task and prompt.md.
node .eas/persona/render.mjs "$PERSONA" "$TASK" > "$PROMPT"

# 2. Start this persona's own cloud simulator with the app; stop it when the script exits.
session=$($EAS simulator:start --platform ios --type agent-device --non-interactive \
  --build-id "$BUILD_ID" --name "Persona $PERSONA, task $TASK" --tag persona-swarm \
  --max-duration-minutes "$MAX_MINUTES" --max-idle-time-minutes 10 --json)
trap '$EAS simulator:stop --non-interactive > /dev/null 2>&1 || true' EXIT
session_url=$(echo "$session" | node -p 'JSON.parse(require("fs").readFileSync(0)).deviceRunSessionUrl ?? ""' || true)
if [ -n "$session_url" ]; then
  set-output session_link "[Session]($session_url)"
fi
set-output artifact_link "[Artifact]($RUN_URL)"
$DEVICE open "$APP_ID" --platform ios > /dev/null

# Tell the agent how to drive the device and where to write its report.
cat >> "$PROMPT" << EOF

## Device

The app is open on the simulator, and the folder agent-output/screens/
exists. Run every shell command alone, never joined with ;, && or |. Run each
device command as \`$DEVICE <command>\`:

- \`screenshot agent-output/screens/<step>.png\`, then read that file: see the
  screen.
- \`snapshot -i\`: list the elements on screen, with references such as @e2.
  References change on each screen, so list them again after each action.
- \`press @e2\`: tap. \`fill @e4 "text"\`: type into a field.
  \`scroll down\` or \`scroll up\`: scroll. \`back\`: go back.

Run \`date\` when you start and every few actions, to keep to the time limit.
If a device command is denied or fails twice in a row, the outcome is
\`blocked-by-environment\`.

Write the report and the record to $REPORT with your Write tool. That file
is the run's result.
EOF

# 3. Run Claude Code headless. It may only run `date` and device commands, may only
#    write in agent-output/, and never sees the job's EXPO_TOKEN.
status=0
reason="The report has no finding line."
env -u EXPO_TOKEN timeout -k 30s "$((MAX_MINUTES * 60 - 30))s" \
  npx --yes @anthropic-ai/claude-code@latest -p "Do the task that standard input describes." \
  --allowedTools "Read,Edit(./agent-output/**),Bash(date),Bash(date *),Bash($DEVICE *)" \
  --permission-mode dontAsk --max-turns 200 \
  --output-format stream-json --verbose < "$PROMPT" > "$LOG" || status=$?

# 4. Collect the result. No report (timeout or crash) becomes a short note instead.
if [ ! -s "$REPORT" ]; then
  if [ "$status" = 124 ]; then
    reason="The agent ran out of time before it wrote a report."
  else
    reason="The agent ended (exit $status) without writing a report. Its result: $(grep -o '"subtype":"[a-z_]*"' "$LOG" | tail -n 1 | cut -d '"' -f 4 || true)."
  fi
  printf '**`%s` · `%s` — no report**\n\n%s\n' "$PERSONA" "$TASK" "$reason" > "$REPORT"
fi
# Close a code block the agent left open, so the doc renders.
if [ $(( $(grep -c '^```' "$REPORT") % 2 )) = 1 ]; then
  echo '```' >> "$REPORT"
fi
cat "$REPORT"

# Pass the one-line finding and the outcome to the Personas doc.
finding=$(awk '/^finding:/ { sub(/^finding:[ \t]*/, ""); gsub(/^"|"$/, ""); gsub(/\|/, "\\|"); print; exit }' "$REPORT")
set-output finding "${finding:-$reason}"
outcome=$(awk '/^outcome:/ { print $2; exit }' "$REPORT")
case "$outcome" in
  goal-achieved | goal-achieved-with-friction | abandoned | wall) ;;
  blocked-by-defect | blocked-by-environment | inconclusive-timeout) ;;
  *) outcome=no-outcome ;;
esac
set-output outcome "$outcome"
