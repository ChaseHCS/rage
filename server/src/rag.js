import fs from 'node:fs';
import path from 'node:path';

const CHUNK_TARGET = 500;
const CHUNK_MAX = 1000;

/**
 * Hard-split a single over-long block at sentence boundaries,
 * falling back to fixed-size cuts for pathological no-sentence text.
 */
function splitOversized(text, max) {
  const sentences = text.match(/[^.!?]+[.!?]+(?:["')\]]+)?\s*|[^.!?]+$/g) || [text];
  const parts = [];
  let current = '';

  for (const sentence of sentences) {
    if (current && (current + sentence).length > max) {
      parts.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current.trim()) parts.push(current.trim());

  return parts.flatMap((part) => {
    if (part.length <= max) return [part];
    const cuts = [];
    for (let i = 0; i < part.length; i += max) cuts.push(part.slice(i, i + max));
    return cuts;
  });
}

/**
 * Split markdown into chunks of roughly CHUNK_TARGET characters by
 * greedily merging paragraphs (blank-line separated blocks, CRLF-safe).
 * Oversized paragraphs are split at sentence boundaries (hard cap
 * CHUNK_MAX). Each chunk is prefixed with the nearest preceding
 * markdown heading so sections retrieve with their context.
 */
export function chunkMarkdown(text, source) {
  const blocks = text
    .split(/(?:\r?\n){2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks = [];
  let current = '';
  let heading = '';

  const flush = () => {
    if (current) chunks.push(current);
    current = '';
  };

  for (const block of blocks) {
    const headingMatch = block.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) heading = headingMatch[1].trim();

    const pieces = block.length > CHUNK_MAX ? splitOversized(block, CHUNK_MAX) : [block];

    for (const piece of pieces) {
      if (current && (current + '\n\n' + piece).length > CHUNK_TARGET) {
        flush();
        current = piece;
      } else {
        current = current ? current + '\n\n' + piece : piece;
      }
    }
  }
  flush();

  return chunks.map((content) => ({
    content:
      heading && !content.includes(heading) ? `${heading}\n\n${content}` : content,
    source,
  }));
}

function cosine(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function keywordScore(query, text) {
  const terms = new Set(
    query.toLowerCase().split(/\W+/).filter((w) => w.length > 2)
  );
  if (!terms.size) return 0;
  let score = 0;
  for (const word of text.toLowerCase().split(/\W+/)) {
    if (terms.has(word)) score++;
  }
  return score;
}

/**
 * Load the knowledge base, embed all chunks, and expose retrieval.
 * If embedding fails (e.g. remote Ollama unreachable or missing the
 * embedding model), falls back to keyword-overlap scoring so the
 * site keeps working.
 */
export async function createRag({ knowledgeDir, embed }) {
  let chunks = [];
  let vectors = [];
  let embedded = false;

  async function load() {
    chunks = [];
    const files = fs
      .readdirSync(knowledgeDir)
      .filter((f) => f.endsWith('.md'))
      .sort();

    for (const file of files) {
      const text = fs.readFileSync(path.join(knowledgeDir, file), 'utf8');
      chunks.push(...chunkMarkdown(text, file));
    }

    if (!chunks.length) {
      console.warn('[rag] no markdown files found in', knowledgeDir);
      embedded = false;
      vectors = [];
      return;
    }

    try {
      vectors = await embed(chunks.map((c) => c.content));
      if (vectors.length !== chunks.length) {
        throw new Error(`embedding count mismatch: ${vectors.length} vectors for ${chunks.length} chunks`);
      }
      embedded = true;
      console.log(`[rag] embedded ${chunks.length} chunks from ${files.length} files`);
    } catch (err) {
      embedded = false;
      vectors = [];
      console.warn('[rag] embedding failed, using keyword fallback:', err.message);
    }
  }

  async function retrieve(query, k = 4) {
    if (!chunks.length) return [];

    if (embedded) {
      try {
        const [queryVector] = await embed([query]);
        return chunks
          .map((chunk, i) => ({ ...chunk, score: cosine(queryVector, vectors[i]) }))
          .sort((a, b) => b.score - a.score)
          .slice(0, k);
      } catch (err) {
        console.warn('[rag] query embedding failed, using keyword fallback:', err.message);
      }
    }

    return chunks
      .map((chunk) => ({ ...chunk, score: keywordScore(query, chunk.content) }))
      .filter((chunk) => chunk.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }

  await load();

  return {
    retrieve,
    reload: load,
    status: () => ({ chunks: chunks.length, embedded }),
  };
}
