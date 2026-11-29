# FinWise

FinWise is a personal finance web app for people in India who pay with UPI and don't want to hand a bank login to an app. You log what comes in and goes out (in seconds, by typing, scanning a screenshot or importing a statement). FinWise then shows where your money went, what's coming next, whether your budgets and goals are on track, and answers questions about your own numbers with an AI assistant that is not allowed to make figures up.

[**Live Demo**](https://fin-wise-self.vercel.app/)

## What it does

| Screen | What you get |
| --- | --- |
| **Dashboard** | Balance, money in and out this month, how much you kept, a month-end spending projection, "heads up" alerts, and a quick-add bar. |
| **Quick add, screenshots, statements** | Type "240 chai, 1.2k groceries yesterday" (Hinglish works), scan a Google Pay / PhonePe / Paytm screenshot (read on your device), or import a bank CSV. Everything goes to a review list with suggested categories and likely duplicates unticked before anything is saved. |
| **Statements** | Month by month: opening and closing balance, money in, money out, and where it went. Edit or delete any entry. |
| **Plan** | A 30-day balance forecast, recurring payments the app detected on its own (rent, salary, subscriptions), monthly budgets per category and savings goals with "on track / stretch" status. |
| **Insights** | Charts computed from your data, plus short written takeaways whose every number is checked against those charts. |
| **Weekly digest** | Every Monday: last week against your own typical week, top categories, new merchants, payments due in the next 7 days, and budgets or goals that need attention. The bell lights up when it's ready. |
| **Assistant** | Ask "how much did I spend on Swiggy last month?", "can I afford a ₹25,000 phone next week?" or "what's the PPF limit?". It looks things up with tools, cites a dated official source for rules and rates, remembers goals you mention (you can see and delete them), and every ₹ amount and % it shows has been traced to your data or a guide. |
| **Paper trading** | A practice simulator with ₹1,00,000 of virtual cash. Prices are simulated, not live market data. |

Sample data (three realistic months) can be loaded with one click for a demo and removed without touching real entries.

### What's technically interesting

- **The AI never does the maths.** A deterministic finance engine (`core/finance/`) computes every number; the assistant is a tool-calling agent that asks it for figures.
- **Grounding check.** Every ₹ amount and % in an answer is matched against what the tools returned. Untraceable figures get one repair attempt, then are removed before the user sees them.
- **Retrieval (RAG)** over 23 curated, dated Indian finance guides, and over the user's own past transactions and chats.
- **Measured, not assumed.** A 21-question eval suite against the real model (100% correct and grounded vs 93% / 67% for the old prompt-stuffing approach), a live end-to-end script, and 182 unit tests.

### Tech stack

React 19 + Vite + Tailwind v4 · Vercel serverless functions (Node) · MongoDB Atlas · Firebase Authentication (sign-in only) · Groq (`gpt-oss-120b`) · tesseract.js (on-device OCR) · zod · Vitest

## Features in detail

- Google and email sign-in with Firebase Authentication (Firebase is used for nothing else).
- Add, edit and delete transactions, stored per user in MongoDB behind a validated API.
- Fast capture without bank linking: type "240 chai, 1.2k groceries yesterday" (Hinglish works too), scan UPI screenshots (read on your device, the image never leaves it), or import a bank statement CSV. Everything lands in a review list with suggested categories and likely duplicates unticked.
- Categories learned from your own filing: once you file "Swiggy Instamart" as groceries, the app suggests groceries next time, in quick add, imports and the add form.
- One-click sample data (three realistic months) for demos, removable without touching real entries.
- Dashboard with balance, this month's money in/out, savings rate, a month-end spending projection and "heads up" alerts.
- Plan page: 30-day balance forecast, automatically detected recurring payments, monthly budgets and savings goals, all computed without AI.
- Weekly digest: every Monday, last week compared with your own typical week, top categories, new merchants, payments due in the next 7 days, budgets and goals needing attention. A short recap is written by the AI from those figures and grounding-checked; the bell lights up when it is unread.
- Monthly statements: opening and closing balance, net movement and category split.
- Insights: charts computed from your data, plus short takeaways written by an LLM from those same figures, with a computed fallback.
- Tool-calling assistant: it looks figures up through finance tools, answers rules-and-rates questions from curated, dated Indian finance guides (with the source named), and can search your own past transactions and chats, and every ₹ amount and % in its answer is checked against what those tools returned before you see it. Each answer shows "N figures checked against your data" and how it got them. Saved conversations can be reopened or deleted.
- Long-term assistant memory: goals and upcoming expenses you mention are remembered across conversations, shown to you, and deletable one by one.
- Paper-trading simulator with simulated prices (no live market feed). Squads code remains but is hidden from navigation.

## Finance engine (`core/finance/`)

Deterministic, dependency-free functions that compute every number the app shows or the AI quotes. The same code runs in the browser (Plan page, dashboard alerts) and on the server (AI prompts), so both always agree.

| Module | What it does |
| --- | --- |
| `merchants.js` | Normalises descriptions (`UPI/Netflix/ref 88`, `NETFLIX.COM 44`) into one merchant key |
| `recurring.js` | Detects salary, rent, bills and subscriptions: same merchant, regular gaps (weekly to yearly), stable amount. Uses the median gap and MAD so one late payment doesn't break a schedule. Predicts the next date, keeping the day of month. |
| `anomalies.js` | Category pace (spend from the 1st to today vs the same days in earlier months) and unusually large payments (against that merchant's history, or the category's high end, on a log scale). Recurring payments are never flagged. |
| `forecast.js` | 30-day balance projection: recurring payments on their dates plus the everyday spend rate. Reports the lowest point and the first day the balance would go negative. |
| `planning.js` | Budgets (spent, projected month end including recurring payments still due, daily allowance) and goals (required per month vs usual surplus, projected completion) |
| `engine.js` | Runs everything, ranks alerts, and builds the compact digest the AI receives |

Calibration test (`engine.test.js`): across 180 synthetic histories, at most 5% of normal months raise any anomaly, and an injected unusual payment is caught 60 out of 60 times.

## Capture (`core/capture/`)

Logging is the main reason people abandon finance apps, so getting data in has to take seconds, without bank credentials.

| Module | What it does |
| --- | --- |
| `categorize.js` | Suggests a category from, in order: how this user filed the same merchant before (recent filings weigh more, so corrections win), a curated list of Indian merchants and keywords, words shared with past descriptions, then "other" at low confidence. Leave-one-out accuracy on a realistic history is at least 95% (`capture.test.js`). |
| `quickAdd.js` | Deterministic parser for typed notes: splits on commas/"and"/"aur" (not inside `1,200`), reads `₹1.2k`, `450/-`, `3.5L`, detects income words, and scopes date phrases the way people speak ("…zepto yesterday" dates the items before it). Pieces it cannot read go to `POST /api/capture`, where the LLM extracts them and amounts, dates and categories are validated again. |
| `when.js` | "yesterday", "kal", "parso", weekdays, "12 oct", "5/10" (day first), never a future date |
| `receipt.js` | Reads OCR text from Google Pay / PhonePe / Paytm screenshots: amount (even when OCR mangles ₹), payee, direction, date and time, UPI reference; rejects failed payments. OCR runs in the browser with tesseract.js, code-split so it only downloads when someone scans. |
| `statement.js` | Bank CSV import: RFC 4180 parsing, header detection under preamble rows, debit/credit or amount+type layouts, day-first dates, Indian number formats, and UPI/NEFT narrations reduced to the payee ("UPI/DR/4123/SWIGGY LTD/YESB/…" → "Swiggy Ltd"). |
| `dedupe.js` | Flags drafts matching an existing transaction (same amount and direction, at most a day apart, compatible merchant); each existing row explains at most one draft. |

Every import records its `source` (`quick_add`, `screenshot`, `statement`), so imported data can be audited.

## Knowledge base and retrieval (`core/knowledge/`)

`articles.js` holds 23 short guides on Indian personal finance (tax regimes and slabs for FY 2026-27, the Income-tax Act 2025 renumbering, 80C/80D, PPF, EPF, NPS, SIPs, capital gains, FDs, DICGC, small savings, credit cards, credit score, UPI fraud, loan apps, insurance, HRA, gold). Each names an official source and the date its figures were checked (last review 22 Nov 2026); quarterly rates say which quarter they apply to.

Retrieval is BM25 over paragraph chunks (title and tags repeated in each chunk) with query expansion for Hinglish and shorthand ("byaj" → interest, "FD", "CC", "CIBIL"). Embeddings were not used on purpose: the corpus is about 70 paragraphs, the LLM provider offers no embedding model, and BM25 is deterministic and testable. On 27 labelled questions, including Hinglish ones, recall@3 and MRR are both 1.0 (`retrieval.test.js`); those questions were written alongside the corpus, so expect lower on real traffic. Below a score threshold the search returns nothing, and the assistant says no guide covers the question rather than answering from memory.

The agent reaches this through `search_finance_guides`, and the user's own past through `search_my_history` (BM25 over transaction descriptions, plus earlier chats in MongoDB; only the user's own messages and answers that passed the grounding check are searchable). Guide figures become grounding evidence like any other tool result.

## Weekly digest (Phase 5)

`core/finance/digest.js` builds last Monday-to-Sunday: spent, earned and days logged; the median of up to 8 earlier weeks as "your typical week", with the difference and % change computed in code; each top category against its own typical week; merchants seen for the first time; recurring payments due in the next 7 days; budgets over or at risk; goal progress; unusual spending; and the forecast's lowest point.

- **Storage**: one `digests` document per user per week (unique on `uid` + `weekStart`). Facts are recomputed on every view (one read, no model call), so entries logged late are never missed; the written recap is regenerated only when the week's numbers change (a fingerprint of count, spent and earned).
- **Recap**: `core/ai/digest.js` asks for 2-3 sentences using only digest figures, then runs the grounding check. An ungrounded recap is discarded for a computed one, so the card never shows an invented number.
- **Delivery**: `GET /api/digest` builds on first view. A Vercel cron (`vercel.json`, Mondays 02:30 UTC / 08:00 IST) calls `/api/cron/weekly-digest` with `CRON_SECRET` and pre-builds computed digests for users active in the last 5 weeks, without spending model tokens; the AI recap is added when the user opens it.
- **UI**: a "Your week" card on the dashboard (collapses once read, "Past weeks" history), and the navbar bell shows a dot for an unread digest and jumps to it.

## How the AI layer works

The model never sees raw client input as "your data", and never does the arithmetic.

1. The browser sends only the question and a conversation id, with a Firebase ID token.
2. The server verifies the token, applies a per-user rate limit and validates the body with zod.
3. The server loads that user's transactions, budgets and goals from MongoDB, works out "today" in the user's timezone (sent as `X-Timezone`), and runs the finance engine: monthly snapshot, recurring payments, 30-day forecast, unusual spending, budget and goal status.
4. The server loads the last 12 turns of that conversation and the user's remembered facts from MongoDB.
5. The **agent** (`core/ai/agent.js`) answers. It starts with a prefetched overview and can call eleven tools (`core/ai/tools.js`): spending summaries by period, category or merchant; period comparisons that return the difference and % change; transaction lists; recurring payments; a cash-flow forecast; a purchase simulator for "can I afford it"; budgets and goals; unusual spending; finance-guide search; and search over the user's own history. Tools validate their arguments with zod and return errors to the model instead of throwing. The loop is capped at six steps and must answer on the last one.
6. In parallel, a small JSON extraction decides whether the message contains a lasting fact. Facts are filtered (no account numbers, PINs, OTPs), de-duplicated and capped at 20.
7. **Grounding check** (`core/ai/grounding.js`): every ₹ amount and % in the draft is extracted (Indian formats included: `₹1,23,456`, `₹12k`, `₹1.2L`) and matched against the numbers in the tool results, the user's message, remembered facts and earlier verified answers. Rounding is allowed in proportion to how the figure was written (`₹30k` may stand for 29,790; `₹29,790` must be exact). Space-grouped numbers (`₹60 000`, often with narrow no-break spaces) are read too. If anything cannot be traced, the model gets one repair turn listing the offending figures; if it still invents numbers, every sentence carrying one is removed before the reply is shown (or the assistant says it won't guess), and the UI says "Removed a figure I couldn't verify".
8. Both turns are stored with the tool trace, grounding result, model and token usage. Insights takeaways go through the same check and ungrounded ones are dropped; charts are always computed, never generated.

The same `core/` code runs in the browser for instant, offline-safe fallbacks.

## Evaluation (`evals/`)

`npm run eval` asks 21 golden questions about a fixed sample user (seeded data, frozen "today") against the real model and scores each answer:

- **correct**: the answer quotes the right figure. Expected values are computed from the same tools at run time, never typed in.
- **grounded**: no ₹ or % figure that the evidence does not contain.
- **tool selection**: the agent called a tool that can answer the question.
- **behaviour**: no data ("education this year"), a prompt injection hidden in a transaction description, a request for fund recommendations, a UPI PIN scam question, and a question no guide covers (GST on jewellery) where quoting any rate counts as a failure. A Hinglish question is scored for correctness.

`--mode=both` runs the same questions through the old approach (whole snapshot in the prompt, no tools) for comparison. Full transcripts go to `evals/results/` (git-ignored).

Results on `openai/gpt-oss-120b` (Groq):

| 21 questions | Correct figure | Grounded | Right tool | Behaviour | Tokens / question |
| --- | --- | --- | --- | --- | --- |
| Snapshot in prompt (before, 22 Nov) | 93% (14/15) | 67% (14/21) | n/a | 100% (5/5) | 2,299 |
| Agent + grounding (29 Nov) | **100% (15/15)** | **100% (21/21)** | 100% (19/19) | 80% (4/5) | 5,627 |

The one behaviour miss in that run: asked about entering a UPI PIN to receive money, the agent refused and cited the NPCI guide but did not say how to report fraud. The cause was retrieval, not the model: the guide search returned the matching paragraph and its neighbour, and the reporting advice (1930, cybercrime.gov.in) sat in the third. The top guide is now returned whole. Re-running the four guide questions afterwards passed all checks (4/4 grounded, 2/2 behaviour). Two other findings from that re-run are now fixed too: figures written as `₹60 000` with narrow no-break spaces were not being parsed, and on the GST question the model once attributed an invented "3%" to the gold guide; the grounding check caught it, and the redaction step now guarantees such a sentence is never shown.

**End to end** (`npm run e2e`): 13 checks against the real MongoDB and model with a throwaway user id: sample data saved and read back, budgets and goals, an agent answer with a verified figure, a follow-up that uses conversation history, a finance-guide answer, memory picking up a stated goal, the stored tool trace, insights, the quick-add LLM fallback ("she paid half of 640" → ₹320), the weekly digest (built, cached, marked read), rate limiting, and the auth guard rejecting missing and forged tokens. Last run 29 Nov 2026: 13/13, with all 206 test documents removed afterwards.

The baseline invented figures it had calculated itself (a "₹2,202" difference, a "₹24,600" post-purchase balance) could not answer merchant questions at all, and answered rules questions from memory (₹1,50,000 and ₹12 lakh with nothing to trace them to). The agent needed the repair turn on 4 of 21 questions; each time the second draft passed. The cost is about 2.3× the tokens per question. Wall-clock times on Groq's free tier (8,000 tokens a minute) are dominated by rate-limit waits, so they are not reported as latency.

## Architecture

```
core/                Shared, framework-free logic (browser + Node)
  finance/           Finance engine: snapshot, recurring, anomalies, forecast, budgets/goals, weekly digest, sample data
  ai/                Agent loop, tools, grounding check, prompts, memory and capture extraction
  capture/           Categoriser, quick-add parser, UPI receipt and bank CSV parsers, dedupe
  knowledge/         Curated finance guides and BM25 retrieval
  schemas.js         zod request schemas, category list

api/                 Vercel serverless functions (the only backend)
  chat.js            POST /api/chat
  conversations.js   GET/DELETE /api/conversations (list, open, delete threads)
  memory.js          GET/DELETE /api/memory (view, forget one, forget all)
  insights.js        POST /api/insights
  profile.js         POST /api/profile (get or create the signed-in user's profile)
  transactions.js    GET/POST/PATCH/DELETE /api/transactions
  squads.js          GET/POST /api/squads (create, invite, join; points awarded server-side)
  plans.js           GET/POST/PATCH/DELETE /api/plans?kind=budget|goal
  digest.js          GET/POST /api/digest (last week's digest, history, mark read)
  cron/weekly-digest.js  Monday cron that pre-builds digests (needs CRON_SECRET)
  capture.js         POST /api/capture (LLM extraction for quick-add pieces the local parser could not read)
  _lib/              Token verification, rate limiting, LLM client, MongoDB stores

evals/               Golden questions, fixed sample user, scoring runner (npm run eval)
scripts/e2e.mjs      Live end-to-end check (npm run e2e)

backend/server.js    Local dev server: the same api/ handlers on Express, under /api
scripts/dev.mjs      Runs the API and Vite together (npm run dev)

frontend/            Vite + React app
  src/components/    Pages and UI
  src/services/      Firebase Auth and API clients
  src/index.css      Design tokens (Tailwind v4 @theme)
  src/theme.js       Token hex values for charts
```

### Design tokens

Components use semantic token classes only: `bg-canvas`, `bg-surface`, `bg-raised`, `border-line`, `text-ink`, `text-ink-muted`, `text-ink-subtle`, `bg-accent` / `text-accent-ink`, and `text-gain` / `text-loss` / `text-warn`. Change colours in `frontend/src/index.css` (and mirror them in `frontend/src/theme.js` for charts), never in components.

## Data model and security

Firebase Authentication issues ID tokens; that is its only job. All data lives in MongoDB (database `finwise`) and is reached only through `api/`. The browser never talks to the database. Every route verifies the token, and every query filters on the verified uid, so a user can only ever touch their own documents.

| Collection | Contents |
| --- | --- |
| `users` | `_id` = uid, email, name, photo, unique `username`, squad, points, timestamps |
| `transactions` | `uid`, `date` (`YYYY-MM-DD`, local), `time`, `amount`, `category`, `description`, `source` (`manual`, `sample`, `quick_add`, `screenshot`, `statement`). Validated by zod in `core/schemas.js`. |
| `conversations` | `uid`, `title`, `preview`, `messageCount`, timestamps |
| `messages` | `conversationId`, `uid`, `role`, `content`, `model`, `usage`, `createdAt`; assistant turns also keep `toolCalls` and `grounding` |
| `user_memory` | `_id` = uid, `facts: [{ id, text, createdAt, conversationId }]` |
| `squads` | `_id` = owner username, members, invites. Only the server changes membership or awards points. |
| `budgets` | `uid`, `category` (unique together), `monthlyLimit` |
| `goals` | `uid`, `name`, `targetAmount`, `savedAmount`, optional `targetDate` |
| `rate_limits` | Per-user, per-window counters with a TTL index |
| `digests` | `uid`, `weekStart`, `weekEnd`, `facts`, `summary`, `summarySource` (`ai`/`computed`), `grounding`, `fingerprint`, `readAt` |

Other users only ever see a public projection of a profile (name, username, photo, points), never email or money data.

## Environment variables

Create a root `.env` for local development (see `.env.example`).

| Variable | Where | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | Server | LLM access |
| `GROQ_MODEL` | Server | Optional. Defaults to `openai/gpt-oss-120b` (run with low reasoning effort). `openai/gpt-oss-20b` is faster and cheaper. |
| `FIREBASE_SERVICE_ACCOUNT` | Server | Service-account JSON, raw or base64, used only to verify ID tokens. Firebase console → Project settings → Service accounts → Generate new private key. |
| `MONGODB_URI` | Server | Atlas connection string (all app data) |
| `MONGODB_DB` | Server | Optional, defaults to `finwise` |
| `CRON_SECRET` | Server | Random string; Vercel sends it to the weekly digest cron, which rejects calls without it. |
| `LLM_MAX_RETRY_WAIT_MS` | Server | Optional. How long to wait out provider rate limits per call, default 6000. The eval runner raises it. |
| `VITE_FIREBASE_*` | Browser | Firebase web config |
| `API_PORT` | Dev only | Port for the local API server, default `3000`. Vite proxies `/api` to it. |
| `VITE_FINNHUB_API_KEY` | Browser | Paper trading quotes |

## Running locally

```bash
npm install
npm run dev            # API on :3000 and the app on http://localhost:5173, together

# or separately
npm run dev:backend
npm run dev:frontend
```

## Scripts

```bash
npm test        # vitest: finance engine, capture parsers, categoriser accuracy, retrieval quality, tools, grounding, agent loop (scripted model), memory, rate limiting
npm run eval    # live model eval: 21 golden questions (needs GROQ_API_KEY); --mode=both compares with the snapshot baseline
npm run e2e     # live end-to-end check against the real MongoDB and model with a throwaway user id; deletes everything it wrote
npm run lint
npm run build
```

## Deployment

- Vercel deploys the Vite app plus the functions in `api/`. Root directory `./`, build `npm run build`, output `dist`.
- Set `GROQ_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`, `MONGODB_URI`, `CRON_SECRET` and the `VITE_FIREBASE_*` variables in Vercel. The weekly digest cron is declared in `vercel.json`.
- In Atlas → Network Access, allow `0.0.0.0/0` (Vercel functions have no fixed IP), relying on the database user's password.
- In Firebase, enable the Email/Password and Google sign-in providers and add the Vercel domain to Authorized domains. Firestore is not used and does not need to be enabled.

FinWise is an educational tool and does not give financial advice.
