// Summarizes one claude -p stream-json log and the run's App.tsx. Counts only typecheck/build commands, and counts a failure only when
// the compiler or build printed an error (an unrelated blocked command in the same Bash call is not a failure).
import {readFileSync} from 'node:fs';
const [logPath, appPath] = process.argv.slice(2);
const lines = readFileSync(logPath, 'utf8').split('\n').filter(Boolean);
const uses = new Map();
const checks = [];
let result = null;
let toolCalls = 0;
for (const line of lines) {
  let j;
  try { j = JSON.parse(line); } catch { continue; }
  if (j.type === 'result') result = j;
  const content = j.message?.content;
  if (!Array.isArray(content)) continue;
  for (const c of content) {
    if (c.type === 'tool_use') {
      toolCalls++;
      if (c.name === 'Bash') uses.set(c.id, c.input?.command ?? '');
    }
    if (c.type === 'tool_result' && uses.has(c.tool_use_id)) {
      const cmd = uses.get(c.tool_use_id);
      if (/^(cd [^;&]*(&&|;) )?(npm run (typecheck|build)|npx tsc)/.test(cmd)) {
        const text = typeof c.content === 'string' ? c.content : (c.content ?? []).map((x) => x.text ?? '').join('');
        const denied = /requires approval|permission/i.test(text);
        // A real failure is a compiler or build error. A chained `ls` that the sandbox blocks is not one.
        const failed = !denied && /error TS\d+|ERR! /.test(text);
        checks.push({failed, denied, errors: text.split('\n').filter((s) => /error TS\d+/.test(s)).slice(0, 2)});
      }
    }
  }
}
const app = readFileSync(appPath, 'utf8');
const parts = new Set([...app.matchAll(/from '@astryxdesign\/core\/([A-Za-z\/-]+)'/g)].map((m) => m[1]));
console.log(JSON.stringify({
  subtype: result?.subtype,
  duration_s: result ? Math.round(result.duration_ms / 1000) : null,
  output_tokens: result?.usage?.output_tokens,
  cost_usd: result?.total_cost_usd,
  tool_calls: toolCalls,
  typecheck_build_runs: checks.length,
  mid_run_failures: checks.slice(0, -1).filter((c) => c.failed).map((c) => c.errors),
  denied_by_permission: checks.filter((c) => c.denied).length,
  last_typecheck_build_failed: checks.length ? checks[checks.length - 1].failed : null,
  astryx_parts_imported: parts.size,
  astryx_parts: [...parts].sort(),
}, null, 1));
