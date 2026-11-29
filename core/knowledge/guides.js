import { ARTICLES, KNOWLEDGE_REVIEWED } from './articles.js';
import { createIndex, search } from './retrieval.js';

// Each paragraph is a chunk; the article title and tags are repeated in every
// chunk so a paragraph about "limits" still matches a question about "PPF".
let index = null;
function guideIndex() {
  index ??= createIndex(
    ARTICLES.flatMap((article) =>
      article.body.map((paragraph, position) => ({
        id: `${article.id}#${position}`,
        articleId: article.id,
        position,
        paragraph,
        text: `${article.title}. ${article.tags.join('. ')}. ${paragraph}`,
      }))
    )
  );
  return index;
}

// Below this BM25 score a match is mostly shared filler words: better to say
// "no guide covers this" than to cite something unrelated.
const MIN_SCORE = 4;

const reviewedLabel = new Date(`${KNOWLEDGE_REVIEWED}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// Best few guides for a question, one entry per guide. The best match comes
// back whole (guides are ~150 words, and the advice a question needs is often
// in a different paragraph from the one that matched, e.g. "how to report
// fraud" under a question about a PIN). Other matches return just the paragraph.
export function searchGuides(query, { limit = 3 } = {}) {
  const hits = search(guideIndex(), query, { limit: 12 }).filter((hit) => hit.score >= MIN_SCORE);
  const seen = new Set();
  const results = [];
  for (const hit of hits) {
    if (seen.has(hit.articleId)) continue;
    seen.add(hit.articleId);
    const article = ARTICLES.find((item) => item.id === hit.articleId);
    results.push({
      id: article.id,
      title: article.title,
      source: article.source,
      // In words: models misread "2026-11-22" as "Nov 2022".
      reviewed: reviewedLabel,
      excerpt: results.length === 0 ? article.body.join(' ') : hit.paragraph,
      score: Math.round(hit.score * 100) / 100,
    });
    if (results.length >= limit) break;
  }
  return results;
}
