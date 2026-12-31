#!/bin/bash
# Measures one run the same way for every run: typecheck, build, the 26 checks, the missing/extra inventory,
# the look of the list screen, the lines of code, and (if a log is given) the time, tokens, cost and build failures.
# Usage: TOOLS=<folder with playwright and @axe-core/playwright installed> measure.sh <runDir> <name> <port> <outRoot> <base|bulk> [claude-log.jsonl]
set -u
RUN=$1; NAME=$2; PORT=$3; OUT=$4; MODE=$5; LOG=${6:-}
HERE=$(cd "$(dirname "$0")" && pwd)
D="$OUT/$NAME"; mkdir -p "$D"
cp "$HERE"/check.mjs "$HERE"/helpers.mjs "$HERE"/inventory.mjs "$HERE"/expected-items.md "$HERE"/visual.mjs "$TOOLS/"
cd "$RUN" || exit 1
npm run typecheck > "$D/typecheck.log" 2>&1; echo "typecheck=$?" > "$D/status.txt"
npm run build > "$D/build.log" 2>&1; echo "build=$?" >> "$D/status.txt"
(npx vite preview --port "$PORT" --strictPort > "$D/preview.log" 2>&1 &)
for i in $(seq 1 30); do curl -s -o /dev/null "http://localhost:$PORT/" && break; sleep 1; done
cd "$TOOLS" || exit 1
node check.mjs "http://localhost:$PORT/" "$D/check" > "$D/check.log" 2>&1
node inventory.mjs "http://localhost:$PORT/" "$D/inventory.json" "$MODE" > "$D/inventory.log" 2>&1
node visual.mjs "http://localhost:$PORT/" "$D/look.json" > "$D/look.log" 2>&1
for pid in $(lsof -t -nP -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null); do kill "$pid"; done
node "$HERE/code-lines.mjs" "$RUN" > "$D/code-lines.json"
if [ -n "$LOG" ]; then node "$HERE/run-stats.mjs" "$LOG" "$RUN/src/App.tsx" > "$D/run.json"; fi
echo "measured $NAME: $(tail -1 "$D/check.log") | inventory: $(tail -1 "$D/inventory.log")"
