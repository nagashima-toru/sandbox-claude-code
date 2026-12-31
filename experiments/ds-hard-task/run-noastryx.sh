#!/bin/bash
# Runs claude -p once, in a copy of the base folder, with the same arguments as the Astryx runs.
# Usage: run-noastryx.sh <promptFile> <baseDir> <runDir> <logFile>
# The prompt is the text block in the prompt file (the same file for every run).
set -u
P=$1; BASE=$2; RUN=$3; LOG=$4
cp -cR "$BASE" "$RUN"
cd "$RUN" || exit 1
sed '1,/^```text$/d;/^```$/,$d' "$P" | claude -p --setting-sources project --strict-mcp-config --output-format stream-json --verbose --permission-mode acceptEdits --max-budget-usd 5 --model claude-sonnet-5-6 --allowedTools "Bash(npx astryx:*)" "Bash(npx tsc:*)" "Bash(npm run:*)" --disallowedTools "WebSearch" "WebFetch" "Agent" "Task" "Bash(npx astryx init:*)" > "$LOG" 2> "$LOG.err"
echo "exit=$?"
