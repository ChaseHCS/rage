const baseUrl = () => (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/$/, '');
const chatModel = () => process.env.CHAT_MODEL || 'llama3.1:8b';
const embedModel = () => process.env.EMBED_MODEL || 'nomic-embed-text';

// Upstream calls must never hang forever — a stalled remote Ollama would
// otherwise pin sockets and leak concurrent-stream slots.
const TIMEOUTS = { tags: 10_000, embed: 30_000, chat: 120_000 };

function headers() {
  const h = { 'Content-Type': 'application/json' };
  // Set OLLAMA_API_KEY when using Ollama Cloud (https://ollama.com) as the host.
  if (process.env.OLLAMA_API_KEY) {
    h['Authorization'] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }
  return h;
}

async function post(path, body, timeoutMs) {
  return fetch(`${baseUrl()}${path}`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

// /api/embed (batch) is the modern endpoint; if it 404s once we remember and
// use the older /api/embeddings (one text at a time) without re-probing.
let useLegacyEmbedEndpoint = false;

/**
 * Embed a batch of texts. Returns an array of embedding vectors.
 */
export async function embed(texts) {
  if (!useLegacyEmbedEndpoint) {
    const res = await post('/api/embed', { model: embedModel(), input: texts }, TIMEOUTS.embed);
    if (res.status === 404) {
      useLegacyEmbedEndpoint = true;
    } else {
      if (!res.ok) throw new Error(`ollama embed failed: ${res.status}`);
      return (await res.json()).embeddings;
    }
  }

  const vectors = [];
  for (const text of texts) {
    const res = await post('/api/embeddings', { model: embedModel(), prompt: text }, TIMEOUTS.embed);
    if (!res.ok) throw new Error(`ollama embeddings failed: ${res.status}`);
    vectors.push((await res.json()).embedding);
  }
  return vectors;
}

/**
 * Start a streaming chat completion.
 * Returns the response body as a web ReadableStream of NDJSON lines
 * in Ollama's /api/chat format.
 */
export async function chatStream(messages) {
  const res = await post(
    '/api/chat',
    { model: chatModel(), messages, stream: true },
    TIMEOUTS.chat
  );
  if (!res.ok) throw new Error(`ollama chat failed: ${res.status}`);
  return res.body;
}

/** List models available on the host (used by /api/health). */
export async function tags() {
  const res = await fetch(`${baseUrl()}/api/tags`, {
    headers: headers(),
    signal: AbortSignal.timeout(TIMEOUTS.tags),
  });
  if (!res.ok) throw new Error(`ollama tags failed: ${res.status}`);
  return res.json();
}
