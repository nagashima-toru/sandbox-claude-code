// Runs a plugin script in the open Penpot file and saves what it returns, without a person copying values.
// It asks a small model (claude -p) to pass the script to the Penpot MCP tool as it is, then takes the
// tool result from the log. It stops if the model changed the script.
// Usage: node read-penpot.mjs <script.js> <out.json> <log.jsonl> [KEY=value ...]   (replaces __KEY__ in the script)
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';

const [script, out, log, ...vars] = process.argv.slice(2);
let code = readFileSync(script, 'utf8');
for (const v of vars) {
  const [key, ...value] = v.split('=');
  code = code.replaceAll(`__${key}__`, value.join('='));
}
const prompt = `Penpot の MCP の execute_code を1回だけ呼んでください。引数は code だけです（sessionId は付けない）。code には、次の <code> の中身を、1文字も変えずに渡してください。ほかのことはしないでください。呼んだ後は「済」とだけ答えてください。\n<code>\n${code}</code>`;
const stdout = execFileSync(
  'claude',
  ['-p', prompt, '--model', 'claude-haiku-5-5', '--tools', '', '--setting-sources', 'user', '--permission-mode', 'dontAsk',
    '--allowedTools', 'mcp__penpot__execute_code,mcp__penpot__high_level_overview',
    '--disallowedTools', 'mcp__claude_ai_*,mcp__penpot__submit_feedback,mcp__penpot__import_image', '--max-budget-usd', '1',
    '--output-format', 'stream-json', '--verbose'],
  {encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'], env: {...process.env, MAX_MCP_OUTPUT_TOKENS: '500000'}},
);
writeFileSync(log, stdout);

const events = stdout.trim().split('\n').map((l) => JSON.parse(l));
const blocks = events.flatMap((e) => (Array.isArray(e.message?.content) ? e.message.content : []));
const call = blocks.find((b) => b.type === 'tool_use' && b.name === 'mcp__penpot__execute_code');
const result = blocks.find((b) => b.type === 'tool_result' && b.tool_use_id === call?.id);
if (!call || !result || result.is_error) throw new Error(`no result: ${JSON.stringify(result?.content ?? null).slice(0, 500)}`);
if (call.input.code.trim() !== code.trim()) throw new Error('the model changed the script');
let text = typeof result.content === 'string' ? result.content : result.content.map((c) => c.text ?? '').join('');
// Claude Code saves a large tool result to a file and leaves its path in the log.
const saved = /Full output saved to: (.+)/.exec(text)?.[1];
if (saved) text = readFileSync(saved.trim(), 'utf8');
writeFileSync(out, JSON.stringify(JSON.parse(text).result, null, 1) + '\n');
console.log(`saved ${out} (cost $${events.find((e) => e.type === 'result')?.total_cost_usd?.toFixed(3)})`);
