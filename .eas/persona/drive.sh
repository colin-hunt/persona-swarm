#!/usr/bin/env bash
set -euo pipefail

: "${PERSONA:?}" "${TASK:?}" "${BUILD_ID:?}" "${MAX_MINUTES:?}"
: "${CLAUDE_CODE_OAUTH_TOKEN:?Add CLAUDE_CODE_OAUTH_TOKEN to the EAS preview environment as a secret.}"

EAS='npx --yes eas-cli@latest'
DEVICE="$EAS simulator:exec npx --yes agent-device@latest"
PROMPT=$(mktemp)
LOG=agent-output/agent-log.jsonl
REPORT=agent-output/report.md
mkdir -p agent-output/screens

node .eas/persona/render.mjs "$PERSONA" "$TASK" > "$PROMPT"

APP_ID=$(npx expo config --json | node -e 'console.log(JSON.parse(require("fs").readFileSync(0, "utf8")).ios?.bundleIdentifier ?? "")')
: "${APP_ID:?The app config has no ios.bundleIdentifier.}"

export EXPO_TOKEN="${EXPO_TOKEN_SIMULATOR:-${EXPO_TOKEN:-}}"
$EAS simulator:start --platform ios --type agent-device --non-interactive \
  --build-id "$BUILD_ID" --name "Persona $PERSONA, task $TASK" --tag persona-swarm \
  --max-duration-minutes "$MAX_MINUTES" --max-idle-time-minutes 10 --json > /dev/null
trap '$EAS simulator:stop --non-interactive > /dev/null 2>&1 || true' EXIT
$DEVICE open "$APP_ID" --platform ios > /dev/null

cat >> "$PROMPT" << EOF

## Device

The app is open on the simulator. Run each device command as
\`$DEVICE <command>\`, alone, never joined with ;, && or |:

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

status=0
env -u EXPO_TOKEN -u EXPO_TOKEN_SIMULATOR timeout -k 30s "$((MAX_MINUTES * 60 - 30))s" \
  npx --yes @anthropic-ai/claude-code@latest -p "Do the task that standard input describes." \
  --allowedTools "Read,Edit(./agent-output/**),Bash(date),Bash($DEVICE *)" \
  --permission-mode dontAsk --max-turns 200 \
  --output-format stream-json --verbose < "$PROMPT" > "$LOG" || status=$?

if [ ! -s "$REPORT" ]; then
  if [ "$status" = 124 ]; then
    reason="The agent ran out of time before it wrote a report."
  else
    reason="The agent ended (exit $status) without writing a report. Its last message: $(tail -n 1 "$LOG" | cut -c 1-300)"
  fi
  printf '**`%s` · `%s` — no report**\n\n%s\n' "$PERSONA" "$TASK" "$reason" > "$REPORT"
fi
cat "$REPORT"
set-output report "$(cat "$REPORT")"
