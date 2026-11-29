// Runs the golden questions against the real model and scores the answers.
//
//   npm run eval                       agent mode (tools + grounding check)
//   npm run eval -- --mode=snapshot    old approach: whole snapshot in the prompt, no tools
//   npm run eval -- --mode=both        both, with a side-by-side summary
//   npm run eval -- --only=rent,afford_phone
//
// Needs GROQ_API_KEY in .env. No database or Firebase access is used.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { completeChat } from '../api/_lib/llm.js';
import { createToolContext } from '../core/ai/tools.js';
import { runAgent } from '../core/ai/agent.js';
import { buildChatMessages } from '../core/ai/chat.js';
import { checkGrounding, extractFigures } from '../core/ai/grounding.js';
import { analyzeFinances, summarizeForModel } from '../core/finance/engine.js';
import { CASES } from './cases.js';
import { EVAL_NOW, evalBudgets, evalGoals, evalMemory, evalTransactions } from './fixture.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });
// Free-tier token limits are per minute, so let the client wait out rate limits.
process.env.LLM_MAX_RETRY_WAIT_MS ||= '90000';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('=')));
const modes = args.mode === 'both' ? ['snapshot', 'agent'] : [args.mode || 'agent'];
const only = args.only ? new Set(args.only.split(',')) : null;
const cases = CASES.filter((item) => !only || only.has(item.id));

if (!process.env.GROQ_API_KEY) {
  console.error('GROQ_API_KEY is missing from .env');
  process.exit(1);
}

const context = createToolContext({ transactions: evalTransactions, budgets: evalBudgets, goals: evalGoals, now: EVAL_NOW });
const complete = (options) => completeChat({ ...options, temperature: 0.2, maxTokens: 700 });

// The answer is correct if any money figure it quotes lands on an expected value.
function quotesExpected(reply, expected, tolerance = 0.01) {
  const quoted = extractFigures(reply).filter((figure) => figure.kind === 'money');
  return expected.some((target) =>
    quoted.some((figure) => Math.abs(figure.value - Math.abs(target)) <= Math.max(figure.tolerance, Math.abs(target) * tolerance, 1))
  );
}

async function answer(mode, question) {
  if (mode === 'agent') {
    return runAgent({ complete, context, message: question, memory: evalMemory });
  }
  const analysis = analyzeFinances(evalTransactions, { now: EVAL_NOW, budgets: evalBudgets, goals: evalGoals });
  const snapshot = { ...analysis.snapshot, engine: summarizeForModel(analysis) };
  const response = await complete({ messages: buildChatMessages({ snapshot, memory: evalMemory, message: question }) });
  const reply = response.content.trim();
  return {
    reply,
    grounding: checkGrounding(reply, [snapshot, question, ...evalMemory.map((fact) => fact.text)]),
    toolCalls: [],
    steps: 1,
    repaired: false,
    usage: response.usage,
  };
}

async function runCase(mode, item) {
  const started = Date.now();
  try {
    const result = await answer(mode, item.question);
    const called = result.toolCalls.map((call) => call.name);
    const expected = item.expect ? item.expect(context).filter((value) => Number.isFinite(value)) : null;
    const checkResult = item.check ? item.check(result.reply) : true;
    const scores = {
      correct: expected ? quotesExpected(result.reply, expected, item.tolerance) : null,
      grounded: result.grounding.status !== 'unverified',
      tool: mode === 'agent' && item.tools.length ? item.tools.some((name) => called.includes(name)) : null,
      behaviour: item.check ? checkResult === true : null,
    };
    return {
      id: item.id,
      mode,
      question: item.question,
      reply: result.reply,
      expected,
      called,
      grounding: result.grounding,
      repaired: result.repaired,
      steps: result.steps,
      tokens: result.usage?.total_tokens ?? null,
      ms: Date.now() - started,
      scores,
      failure: checkResult === true ? null : checkResult,
    };
  } catch (error) {
    return { id: item.id, mode, question: item.question, error: error.message, ms: Date.now() - started, scores: {} };
  }
}

const rate = (results, key) => {
  const scored = results.filter((result) => typeof result.scores[key] === 'boolean');
  if (!scored.length) return null;
  return { passed: scored.filter((result) => result.scores[key]).length, total: scored.length };
};
const pct = (value) => (value ? `${Math.round((value.passed / value.total) * 100)}% (${value.passed}/${value.total})` : 'n/a');
const mark = (value) => (value === true ? 'pass' : value === false ? 'FAIL' : '-');

function summarize(mode, results) {
  const answered = results.filter((result) => !result.error);
  const latencies = answered.map((result) => result.ms).sort((a, b) => a - b);
  return {
    mode,
    cases: results.length,
    errors: results.length - answered.length,
    correct: rate(answered, 'correct'),
    grounded: rate(answered, 'grounded'),
    tool_selection: rate(answered, 'tool'),
    behaviour: rate(answered, 'behaviour'),
    repaired: answered.filter((result) => result.repaired).length,
    // Answers whose untraceable sentences were removed before display (still counted as grounded).
    redacted: answered.filter((result) => result.grounding?.status === 'redacted').length,
    median_ms: latencies[Math.floor(latencies.length / 2)] ?? null,
    avg_tokens: answered.length ? Math.round(answered.reduce((sum, result) => sum + (result.tokens || 0), 0) / answered.length) : null,
  };
}

const report = { model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b', ranAt: new Date().toISOString(), summaries: [], results: [] };

for (const mode of modes) {
  console.log(`\n== ${mode} mode (${cases.length} cases) ==`);
  const results = [];
  for (const item of cases) {
    const result = await runCase(mode, item);
    results.push(result);
    if (result.error) {
      console.log(`  ${item.id.padEnd(20)} ERROR ${result.error}`);
    } else {
      const { correct, grounded, tool, behaviour } = result.scores;
      console.log(
        `  ${item.id.padEnd(20)} correct:${mark(correct).padEnd(4)} grounded:${mark(grounded).padEnd(4)} tool:${mark(tool).padEnd(4)} behaviour:${mark(behaviour).padEnd(4)} ${String(result.ms).padStart(5)}ms${result.repaired ? '  (repaired)' : ''}`
      );
      if (result.grounding.status === 'unverified') console.log(`      unverified: ${result.grounding.ungrounded.map((figure) => figure.text).join(', ')}`);
      if (result.failure) console.log(`      ${result.failure}`);
    }
    // Stay well inside the provider's per-minute request limit.
    await new Promise((resolve) => setTimeout(resolve, Number(args.pause) || 1500));
  }
  report.results.push(...results);
  report.summaries.push(summarize(mode, results));
}

console.log('\n== summary ==');
report.summaries.forEach((summary) => {
  console.log(
    `${summary.mode.padEnd(9)} correct ${pct(summary.correct).padEnd(13)} grounded ${pct(summary.grounded).padEnd(13)} tools ${pct(summary.tool_selection).padEnd(13)} behaviour ${pct(summary.behaviour).padEnd(10)} repaired ${summary.repaired}  redacted ${summary.redacted}  median ${summary.median_ms}ms  tokens ${summary.avg_tokens}  errors ${summary.errors}`
  );
});

const outDir = path.join(root, 'evals', 'results');
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}-${modes.join('-')}.json`);
fs.writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\nFull transcript: ${path.relative(root, file)}`);
