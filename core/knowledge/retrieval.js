// Lexical retrieval (BM25) with query expansion for Hinglish and finance shorthand.
//
// Why not embeddings: the corpus is ~70 curated paragraphs, Groq offers no
// embedding model, and BM25 is deterministic, dependency-free and easy to test
// (see retrieval.test.js for recall@3 on labelled questions). The same
// createIndex/search interface could sit in front of a vector store later.

const STOPWORDS = new Set(
  'a an and are as at be but by can do does for from how i if in into is it its me my of on or should so than that the their them then there these this to was what when where which who why will with you your am have has had about much many any more most'.split(
    ' '
  )
);

// Query-side synonyms: Hinglish, abbreviations and common misspellings.
const EXPANSIONS = {
  kharcha: ['spending', 'expenses'],
  bachat: ['savings', 'saving'],
  byaj: ['interest'],
  karz: ['debt', 'loan'],
  karza: ['debt', 'loan'],
  udhaar: ['debt', 'loan', 'credit'],
  paisa: ['money'],
  naukri: ['job', 'salary'],
  kamai: ['income', 'salary'],
  fd: ['fixed', 'deposit'],
  rd: ['recurring', 'deposit'],
  cc: ['credit', 'card'],
  pf: ['provident', 'fund', 'epf'],
  cibil: ['credit', 'score'],
  sip: ['sip', 'mutual', 'fund'],
  mf: ['mutual', 'fund'],
  elss: ['elss', 'tax', 'mutual', 'fund'],
  ltcg: ['long', 'term', 'capital', 'gains'],
  stcg: ['short', 'term', 'capital', 'gains'],
  bnpl: ['pay', 'later', 'loan'],
  emi: ['emi', 'loan', 'repayment'],
  scam: ['fraud', 'scam'],
  froud: ['fraud'],
  fraudster: ['fraud'],
  hacked: ['fraud', 'unauthorised'],
  mediclaim: ['health', 'insurance'],
  pension: ['pension', 'retirement', 'nps'],
  retire: ['retirement', 'pension'],
  regime: ['regime', 'tax'],
  slab: ['slabs', 'tax'],
  '80c': ['80c', 'deduction', 'section', '123'],
  '80d': ['80d', 'health', 'insurance', 'deduction'],
  payslip: ['payslip', 'salary', 'slip'],
  ctc: ['ctc', 'salary'],
};

// Very light stemming: enough to match "deposits"/"deposit", "savings"/"saving".
function stem(token) {
  if (token.length <= 4 || /\d/.test(token)) return token;
  return token.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '');
}

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/₹/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !STOPWORDS.has(token))
    .map(stem);
}

function expandQuery(text) {
  const raw = String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const expanded = raw.flatMap((token) => [token, ...(EXPANSIONS[token] || [])]);
  return tokenize(expanded.join(' '));
}

const K1 = 1.2;
const B = 0.75;

// documents: [{ id, text, ...anything }]; returns an index for search().
export function createIndex(documents) {
  const docs = documents.map((doc) => {
    const tokens = tokenize(doc.text);
    const counts = new Map();
    tokens.forEach((token) => counts.set(token, (counts.get(token) || 0) + 1));
    return { doc, counts, length: tokens.length };
  });
  const documentFrequency = new Map();
  docs.forEach(({ counts }) => counts.forEach((_, token) => documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1)));
  const averageLength = docs.reduce((sum, item) => sum + item.length, 0) / Math.max(docs.length, 1);
  return { docs, documentFrequency, averageLength, size: docs.length };
}

export function search(index, query, { limit = 5, expand = true } = {}) {
  const terms = [...new Set(expand ? expandQuery(query) : tokenize(query))];
  if (!terms.length || !index.size) return [];
  const idf = (term) => {
    const df = index.documentFrequency.get(term) || 0;
    return Math.log(1 + (index.size - df + 0.5) / (df + 0.5));
  };
  return index.docs
    .map(({ doc, counts, length }) => {
      let score = 0;
      terms.forEach((term) => {
        const tf = counts.get(term);
        if (!tf) return;
        score += idf(term) * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * length) / index.averageLength)));
      });
      return { ...doc, score };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
