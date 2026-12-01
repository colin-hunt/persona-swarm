#!/usr/bin/env bash
set -euo pipefail

: "${PERSONA:?}" "${TASK:?}" "${BUILD_ID:?}" "${MAX_MINUTES:?}"
: "${CLAUDE_CODE_OAUTH_TOKEN:?Add CLAUDE_CODE_OAUTH_TOKEN to the EAS preview environment as a secret.}"

mkdir -p agent-output/screens
node .eas/persona/render.mjs "$PERSONA" "$TASK" > agent-output/prompt.md

APP_ID=$(npx expo config --json | node -e 'console.log(JSON.parse(require("fs").readFileSync(0, "utf8")).ios?.bundleIdentifier ?? "")')
: "${APP_ID:?The app config has no ios.bundleIdentifier.}"

export EXPO_TOKEN="${EXPO_TOKEN_SIMULATOR:-${EXPO_TOKEN:-}}"
npx --yes eas-cli@latest simulator:start --platform ios --type agent-device --non-interactive \
  --build-id "$BUILD_ID" --name "Persona $PERSONA, task $TASK" --tag persona-swarm \
  --max-duration-minutes "$MAX_MINUTES" --max-idle-time-minutes 10 --json > /tmp/session.json
trap 'npx --yes eas-cli@latest simulator:stop --non-interactive > /dev/null 2>&1 || true' EXIT
npx --yes eas-cli@latest simulator:exec npx --yes agent-device@latest open "$APP_ID" --platform ios > /dev/null

DEVICE='npx --yes eas-cli@latest simulator:exec npx --yes agent-device@latest'
cat >> agent-output/prompt.md << EOF

## Device

The app is open on the simulator. Run each device command as
\`$DEVICE <command>\`, alone, never joined with ;, && or |:

- \`screenshot agent-output/screens/<step>.png\`, then read that file: see the
  screen.
- \`snapshot -i\`: list the elements on screen, with references such as @e2.
  References change on each screen, so list them again after each action.
- \`press @e2\`: tap. \`fill @e4 "text"\`: type into a field.
  \`scroll down\` or \`scroll up\`: scroll.

Write the report and the record to agent-output/report.md with your file
tools. That file is the run's result.
EOF

env -u EXPO_TOKEN -u EXPO_TOKEN_SIMULATOR timeout "${MAX_MINUTES}m" \
  npx --yes @anthropic-ai/claude-code@latest -p "Do the task that standard input describes." \
  --allowedTools "Read,Write,Bash($DEVICE *)" --permission-mode dontAsk --max-turns 200 \
  --output-format stream-json --verbose < agent-output/prompt.md > agent-output/agent-log.jsonl || true

if [ ! -s agent-output/report.md ]; then
  printf '**`%s` · `%s` — no report**\n\nThe agent ended without writing a report. Its log is in this job'"'"'s artifacts.\n' \
    "$PERSONA" "$TASK" > agent-output/report.md
fi
cat agent-output/report.md
set-output report "$(cat agent-output/report.md)"
