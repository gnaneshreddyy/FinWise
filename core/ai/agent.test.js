import { describe, expect, it } from 'vitest';
import { resolvePeriod } from '../finance/periods.js';
import { createToolContext, executeTool, toolDefinitions } from './tools.js';
import { checkGrounding, collectEvidence, extractFigures } from './grounding.js';
import { runAgent } from './agent.js';
import { generateSampleTransactions } from '../finance/sampleData.js';

const now = new Date(2026, 9, 20, 18, 0); // 20 Oct 2026
const transactions = generateSampleTransactions({ now, months: 4 });
const context = createToolContext({
  transactions,
  budgets: [{ category: 'food', monthlyLimit: 5000 }],
  goals: [{ name: 'Goa trip', targetAmount: 30000, savedAmount: 8000, targetDate: '2027-01-31' }],
  now,
});

describe('resolvePeriod', () => {
  it('resolves named periods against today and never runs past it', () => {
    expect(resolvePeriod({ period: 'last_month' }, now)).toMatchObject({ from: '2026-09-01', to: '2026-09-30' });
    expect(resolvePeriod({ period: 'this_month' }, now)).toMatchObject({ from: '2026-10-01', to: '2026-10-20' });
    expect(resolvePeriod({ period: 'last_7_days' }, now)).toMatchObject({ from: '2026-10-14', to: '2026-10-20' });
  });

  it('orders custom bounds and rejects missing ones', () => {
    expect(resolvePeriod({ period: 'custom', from: '2026-09-30', to: '2026-09-01' }, now)).toMatchObject({ from: '2026-09-01', to: '2026-09-30' });
    expect(() => resolvePeriod({ period: 'custom', from: '2026-09-01' }, now)).toThrow(/from and to/);
  });
});

describe('tools', () => {
  it('exposes OpenAI-style function definitions', () => {
    const definitions = toolDefinitions();
    expect(definitions.every((tool) => tool.type === 'function' && tool.function.parameters.type === 'object')).toBe(true);
    expect(definitions.map((tool) => tool.function.name)).toContain('simulate_purchase');
  });

  it('totals spending exactly as a manual sum would', () => {
    const result = executeTool(context, 'get_spending_summary', { period: 'last_month', category: 'food' });
    const manual = transactions
      .filter((row) => row.rawDate.startsWith('2026-09') && row.category === 'food' && row.amount < 0)
      .reduce((sum, row) => sum - row.amount, 0);
    expect(result.total).toBeCloseTo(manual, 2);
    expect(result.breakdown[0]).toMatchObject({ key: 'food', share: 1 });
  });

  it('matches merchants loosely', () => {
    const result = executeTool(context, 'get_spending_summary', { period: 'all_time', merchant: 'SWIGGY' });
    expect(result.transaction_count).toBeGreaterThan(0);
    expect(result.largest.every((row) => /swiggy/i.test(row.description))).toBe(true);
  });

  it('computes differences and percentage change so the model never has to', () => {
    const result = executeTool(context, 'compare_periods', {
      current: { period: 'this_month' },
      previous: { period: 'last_month' },
      category: 'groceries',
    });
    expect(result.difference).toBeCloseTo(result.current.total - result.previous.total, 2);
    expect(result.change_pct).toBeCloseTo(((result.current.total - result.previous.total) / result.previous.total) * 100, 1);
    expect(result.note).toMatch(/not finished/);
  });

  it('simulates a purchase by lowering every later balance by its amount', () => {
    const result = executeTool(context, 'simulate_purchase', { amount: 25000, date: '2026-10-27', label: 'phone' });
    expect(result.balance_after_purchase).toBeCloseTo(result.balance_before_purchase - 25000, 2);
    expect(result.lowest_balance_with).toBeLessThanOrEqual(result.lowest_balance_without - 25000 + 0.01);
    expect(result.goal_delays[0].goal).toBe('Goa trip');
  });

  it('returns errors instead of throwing on bad calls', () => {
    expect(executeTool(context, 'drop_tables', {})).toEqual({ error: 'Unknown tool "drop_tables".' });
    expect(executeTool(context, 'get_spending_summary', '{not json')).toEqual({ error: 'Arguments were not valid JSON.' });
    expect(executeTool(context, 'get_spending_summary', { period: 'yesterday' }).error).toMatch(/Invalid arguments: period/);
    expect(executeTool(context, 'get_spending_summary', { period: 'custom' }).error).toMatch(/from and to/);
  });
});

describe('extractFigures', () => {
  it.each([
    ['You spent ₹1,23,456 overall', 123456],
    ['about ₹12k on food', 12000],
    ['₹1.2L saved', 120000],
    ['Rs. 500 on chai', 500],
    ['roughly 4,500 rupees', 4500],
    ['**₹29,790**', 29790],
  ])('%s -> %d', (text, value) => {
    expect(extractFigures(text)[0]).toMatchObject({ kind: 'money', value });
  });

  it('reads percentages and ignores dates and plain counts', () => {
    const figures = extractFigures('Food was 41% of spending across 12 payments on 2026-10-14.');
    expect(figures).toEqual([expect.objectContaining({ kind: 'percent', value: 41 })]);
  });

  it('allows rounding in proportion to how the figure was written', () => {
    expect(checkGrounding('about ₹30k', [{ total: 29790 }]).status).toBe('verified');
    expect(checkGrounding('₹29,800', [{ total: 29790 }]).status).toBe('verified');
    expect(checkGrounding('₹29,500', [{ total: 29790 }]).status).toBe('unverified');
  });
});

describe('checkGrounding', () => {
  it('verifies figures found in tool results, including fractions quoted as percentages', () => {
    const result = checkGrounding('You spent **₹4,694** on food, 16% of the month.', [{ total: 4694.2, share: 0.16 }]);
    expect(result).toEqual({ status: 'verified', checked: 2, ungrounded: [] });
  });

  it('flags figures nobody returned', () => {
    const result = checkGrounding('That is ₹36 more than last month.', [{ current: 29790, previous: 29754 }]);
    expect(result.status).toBe('unverified');
    expect(result.ungrounded).toEqual([{ kind: 'money', text: '₹36', value: 36 }]);
  });

  it('accepts figures the user gave', () => {
    expect(checkGrounding('A ₹60,000 laptop is a big goal.', ['I want a ₹60,000 laptop']).status).toBe('verified');
  });

  it('does not treat date parts in tool results as evidence', () => {
    expect(collectEvidence([{ date: '2026-10-28' }]).money).not.toContain(28);
  });

  it('reports no_figures for answers without amounts', () => {
    expect(checkGrounding('Log a few more transactions first.', []).status).toBe('no_figures');
  });
});

// Scripted stand-in for the model: returns the queued responses in order and
// records what it was asked.
function scriptedModel(responses) {
  const calls = [];
  const complete = async (request) => {
    calls.push({ toolChoice: request.toolChoice, messages: request.messages.map((message) => ({ ...message })) });
    const next = responses.shift();
    if (!next) throw new Error('script exhausted');
    return { usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }, model: 'fake', toolCalls: [], content: '', ...next };
  };
  return { complete, calls };
}

const toolCall = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });

describe('runAgent', () => {
  const comparison = executeTool(context, 'compare_periods', { current: { period: 'this_month' }, previous: { period: 'last_month' }, category: 'groceries' });
  const fmt = (value) => `₹${Math.abs(value).toLocaleString('en-IN')}`;

  it('runs tools, feeds results back, and verifies the final answer', async () => {
    const model = scriptedModel([
      { toolCalls: [toolCall('c1', 'compare_periods', { current: { period: 'this_month' }, previous: { period: 'last_month' }, category: 'groceries' })] },
      { content: `Groceries are ${fmt(comparison.current.total)} vs ${fmt(comparison.previous.total)}, a change of ${fmt(comparison.difference)}.` },
    ]);
    const result = await runAgent({ complete: model.complete, context, message: 'groceries vs last month?' });

    expect(result.grounding.status).toBe('verified');
    expect(result.toolCalls).toEqual([expect.objectContaining({ name: 'compare_periods', error: null })]);
    expect(result.steps).toBe(2);
    expect(result.usage.total_tokens).toBe(30);
    const toolMessage = model.calls[1].messages.find((message) => message.role === 'tool');
    expect(JSON.parse(toolMessage.content).difference).toBe(comparison.difference);
  });

  it('asks for one repair when a figure cannot be traced, then accepts the fix', async () => {
    const model = scriptedModel([
      { content: 'You spent ₹12,345 this month.' },
      { content: `You spent ${fmt(executeTool(context, 'get_overview').this_month.spent)} this month.` },
    ]);
    const result = await runAgent({ complete: model.complete, context, message: 'how much this month?' });

    expect(result.repaired).toBe(true);
    expect(result.firstDraft.grounding.ungrounded[0].text).toBe('₹12,345');
    expect(result.grounding.status).toBe('verified');
    expect(model.calls[1].messages.at(-1).content).toMatch(/₹12,345/);
  });

  it('removes sentences that still carry invented figures after the repair', async () => {
    const model = scriptedModel([
      { content: 'GST on jewellery is 3%.' },
      { content: 'The gold guide says GST on jewellery is 3%. Gold ETFs are regulated by SEBI and track the gold price.' },
    ]);
    const result = await runAgent({ complete: model.complete, context, message: 'GST on gold?' });
    expect(result.reply).toBe('Gold ETFs are regulated by SEBI and track the gold price.');
    expect(result.grounding).toMatchObject({ status: 'redacted', removed: [{ kind: 'percent', text: '3%' }] });
  });

  it('falls back to a plain refusal when nothing survives redaction', async () => {
    const model = scriptedModel([{ content: 'About ₹12,345.' }, { content: 'Roughly ₹54,321.' }]);
    const result = await runAgent({ complete: model.complete, context, message: 'how much?' });
    expect(result.grounding.status).toBe('redacted');
    expect(result.reply).toMatch(/won't guess/);
  });

  it('can return the raw unverified answer when redaction is off', async () => {
    const model = scriptedModel([{ content: 'About ₹12,345.' }, { content: 'Roughly ₹54,321.' }]);
    const result = await runAgent({ complete: model.complete, context, message: 'how much?', redact: false });
    expect(result.grounding.status).toBe('unverified');
    expect(result.reply).toBe('Roughly ₹54,321.');
  });

  it('forces a final answer on the last step instead of looping forever', async () => {
    const loop = Array.from({ length: 2 }, (_, index) => ({ toolCalls: [toolCall(`c${index}`, 'get_recurring_payments', {})] }));
    const model = scriptedModel([...loop, { content: 'Here is what I found.' }]);
    const result = await runAgent({ complete: model.complete, context, message: 'subscriptions?', maxSteps: 3 });
    expect(model.calls.at(-1).toolChoice).toBe('none');
    expect(result.reply).toBe('Here is what I found.');
  });

  it('passes tool errors back to the model rather than crashing', async () => {
    const model = scriptedModel([
      { toolCalls: [toolCall('c1', 'get_spending_summary', { period: 'custom' })] },
      { content: 'I need a date range for that.' },
    ]);
    const result = await runAgent({ complete: model.complete, context, message: 'spending?' });
    expect(result.toolCalls[0].error).toMatch(/from and to/);
    expect(result.reply).toBe('I need a date range for that.');
  });

  it('treats verified earlier answers as evidence for follow-ups, but not unverified ones', async () => {
    const history = [
      { role: 'user', content: 'rent?' },
      { role: 'assistant', content: 'Your rent is ₹12,000.', verified: true },
      { role: 'assistant', content: 'Your gym is ₹2,222.', verified: false },
    ];
    const ok = await runAgent({ complete: scriptedModel([{ content: 'Yes, ₹12,000 for rent.' }]).complete, context, message: 'again?', history, repair: false });
    const bad = await runAgent({ complete: scriptedModel([{ content: 'Gym is ₹2,222.' }]).complete, context, message: 'gym?', history, repair: false, redact: false });
    expect(ok.grounding.status).toBe('verified');
    expect(bad.grounding.status).toBe('unverified');
  });
});

describe('retrieval tools', () => {
  it('search_finance_guides returns cited, dated excerpts', () => {
    const result = executeTool(context, 'search_finance_guides', { query: 'PPF yearly limit' });
    expect(result.results[0]).toMatchObject({ title: 'Public Provident Fund (PPF)', url: expect.stringMatching(/^https:\/\//) });
    expect(result.results[0].excerpt).toMatch(/₹1,50,000/);
  });

  it('search_finance_guides admits when nothing covers the question', () => {
    const result = executeTool(context, 'search_finance_guides', { query: 'cricket world cup schedule' });
    expect(result.results).toEqual([]);
    expect(result.note).toMatch(/No guide covers this/);
  });

  it('guide figures count as grounding evidence', () => {
    const result = executeTool(context, 'search_finance_guides', { query: 'PPF yearly limit' });
    expect(checkGrounding('You can invest up to ₹1,50,000 a year in PPF.', [result]).status).toBe('verified');
  });

  it('search_my_history finds past transactions and earlier conversations', async () => {
    const withChats = createToolContext({
      transactions,
      now,
      searchConversations: async (query) => [{ date: '2026-10-02', who: 'user', excerpt: `I want to cut down on ${query}` }],
    });
    const result = await executeTool(withChats, 'search_my_history', { query: 'netflix' });
    expect(result.transactions.matching_count).toBeGreaterThan(0);
    expect(result.transactions.most_recent.description).toMatch(/netflix/i);
    expect(result.past_conversations[0].excerpt).toMatch(/netflix/);
  });

  it('async tool failures come back as errors, not rejections', async () => {
    const broken = createToolContext({ transactions, now, searchConversations: async () => { throw new Error('db down'); } });
    expect(await executeTool(broken, 'search_my_history', { query: 'netflix' })).toEqual({ error: 'db down' });
  });

  it('the agent awaits async tools', async () => {
    const model = scriptedModel([
      { toolCalls: [toolCall('h1', 'search_my_history', { query: 'netflix' })] },
      { content: 'Your last Netflix payment was ₹649.' },
    ]);
    const result = await runAgent({ complete: model.complete, context, message: 'last netflix?' });
    expect(result.grounding.status).toBe('verified');
    expect(JSON.parse(model.calls[1].messages.find((message) => message.role === 'tool').content).transactions.matching_count).toBeGreaterThan(0);
  });
});

describe('number formats models actually emit', () => {
  it('reads space-grouped thousands, including narrow no-break spaces', () => {
    expect(extractFigures('A rebate of up to ₹60 000 applies')[0]).toMatchObject({ value: 60000 });
    expect(extractFigures('standard deduction of ₹75 000')[0]).toMatchObject({ value: 75000 });
    expect(extractFigures('income up to ₹4  lakh')[0]).toMatchObject({ value: 400000 });
  });

  it('does not glue unrelated numbers together', () => {
    expect(extractFigures('₹500 30 times').map((figure) => figure.value)).toEqual([500]);
    expect(extractFigures('₹4 lakh – ₹8 lakh').map((figure) => figure.value)).toEqual([400000, 800000]);
  });

  it('verifies the tax answer that used to be flagged', () => {
    const guide = executeTool(context, 'search_finance_guides', { query: 'new regime rebate 12 lakh standard deduction' });
    const reply = 'A rebate under Section 87A of up to ₹60 000 applies, and the standard deduction of ₹75 000 means salary up to ₹12.75 lakh can be tax-free.';
    expect(checkGrounding(reply, [guide]).status).toBe('verified');
  });
});
