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

// Best few guides for a question, with the matching paragraph plus its
// neighbour for context. One entry per guide.
export function searchGuides(query, { limit = 3 } = {}) {
  const hits = search(guideIndex(), query, { limit: 12 }).filter((hit) => hit.score >= MIN_SCORE);
  const seen = new Set();
  const results = [];
  for (const hit of hits) {
    if (seen.has(hit.articleId)) continue;
    seen.add(hit.articleId);
    const article = ARTICLES.find((item) => item.id === hit.articleId);
    const next = article.body[hit.position + 1];
    results.push({
      id: article.id,
      title: article.title,
      source: article.source,
      reviewed: KNOWLEDGE_REVIEWED,
      excerpt: next && hit.position === 0 ? `${hit.paragraph} ${next}` : hit.paragraph,
      score: Math.round(hit.score * 100) / 100,
    });
    if (results.length >= limit) break;
  }
  return results;
}
