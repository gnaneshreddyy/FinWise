import { TOOLS, executeTool, toolDefinitions } from './tools.js';
import { checkGrounding, redactUngrounded, repairInstruction } from './grounding.js';
import { AGENT_SYSTEM_PROMPT } from './chat.js';

// Provider-agnostic tool-calling loop.
//
// `complete({ messages, tools, toolChoice })` must resolve to
// { content, toolCalls: [{ id, function: { name, arguments } }], usage, model }.
// Keeping the model behind that function lets the eval suite and unit tests
// drive the same loop with a scripted fake.

const MAX_STEPS = 6;

function addUsage(total, usage) {
  if (!usage) return total;
  return {
    prompt_tokens: (total.prompt_tokens || 0) + (usage.prompt_tokens || 0),
    completion_tokens: (total.completion_tokens || 0) + (usage.completion_tokens || 0),
    total_tokens: (total.total_tokens || 0) + (usage.total_tokens || 0),
  };
}

export async function runAgent({ complete, context, message, history = [], memory = [], maxSteps = MAX_STEPS, repair = true, redact = true }) {
  const overview = executeTool(context, 'get_overview', {});
  const ledger = [{ name: 'get_overview', args: {}, result: overview, prefetched: true }];
  const remembered = memory.length ? memory.map((fact) => `- ${fact.text}`).join('\n') : '(nothing yet)';

  const messages = [
    { role: 'system', content: AGENT_SYSTEM_PROMPT },
    { role: 'system', content: `TODAY: ${context.today}\nOVERVIEW (result of get_overview, already fetched):\n${JSON.stringify(overview)}` },
    { role: 'system', content: `THINGS THE USER HAS TOLD YOU:\n${remembered}` },
    ...history.map(({ role, content }) => ({ role, content })),
    { role: 'user', content: message },
  ];

  // Evidence the reply may quote: tool results, the user's words, remembered
  // facts, and earlier answers that passed this same check.
  const evidence = () => [
    ...ledger.map((entry) => entry.result),
    message,
    ...memory.map((fact) => fact.text),
    ...history.filter((turn) => turn.role === 'user' || turn.verified).map((turn) => turn.content),
  ];

  const tools = toolDefinitions(TOOLS);
  let usage = {};
  let model = null;
  let repaired = false;
  let firstDraft = null;

  for (let step = 0; step < maxSteps; step += 1) {
    // On the last step the model must answer with what it already has.
    const toolChoice = step === maxSteps - 1 ? 'none' : 'auto';
    const response = await complete({ messages, tools, toolChoice });
    usage = addUsage(usage, response.usage);
    model = response.model || model;

    if (response.toolCalls?.length && toolChoice !== 'none') {
      messages.push({ role: 'assistant', content: response.content || '', tool_calls: response.toolCalls });
      // Calls in one step are independent, so they run concurrently.
      const results = await Promise.all(response.toolCalls.map((call) => executeTool(context, call.function?.name, call.function?.arguments)));
      response.toolCalls.forEach((call, index) => {
        let args = call.function?.arguments;
        try {
          args = typeof args === 'string' ? JSON.parse(args || '{}') : args;
        } catch {
          // keep the raw string for the trace
        }
        ledger.push({ name: call.function?.name, args, result: results[index] });
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(results[index]) });
      });
      continue;
    }

    const reply = (response.content || '').trim();
    const grounding = checkGrounding(reply, evidence());
    if (grounding.status === 'unverified' && repair && !repaired && step < maxSteps - 1) {
      repaired = true;
      firstDraft = { reply, grounding };
      messages.push({ role: 'assistant', content: reply });
      messages.push({ role: 'user', content: repairInstruction(grounding.ungrounded) });
      continue;
    }

    // Still untraceable after the repair turn: remove those sentences rather than
    // show them. The trace keeps what was removed, and the UI says so.
    let finalReply = reply;
    let finalGrounding = grounding;
    if (grounding.status === 'unverified' && redact) {
      const redacted = redactUngrounded(reply, grounding.ungrounded);
      finalReply = redacted ?? "I couldn't find a figure for that in your data or in the finance guides, so I won't guess.";
      finalGrounding = { ...checkGrounding(finalReply, evidence()), status: 'redacted', removed: grounding.ungrounded };
    }

    return {
      reply: finalReply,
      grounding: finalGrounding,
      repaired,
      firstDraft,
      toolCalls: ledger.filter((entry) => !entry.prefetched).map(({ name, args, result }) => ({ name, args, error: result?.error ?? null })),
      steps: step + 1,
      usage,
      model,
    };
  }

  throw new Error('The assistant did not produce an answer.');
}
