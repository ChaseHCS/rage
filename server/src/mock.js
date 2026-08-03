/**
 * Mock Ollama backend for local development (MOCK_OLLAMA=1).
 * Provides deterministic fake embeddings (so retrieval ordering still
 * behaves) and a canned word-by-word streaming chat reply.
 */

export async function embed(texts) {
  return texts.map((text) => {
    const vector = new Array(64).fill(0);
    for (const word of text.toLowerCase().split(/\W+/)) {
      if (!word) continue;
      let hash = 0;
      for (const ch of word) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
      vector[hash % 64] += 1;
    }
    return vector;
  });
}

export async function chatStream(messages) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const question = lastUser ? lastUser.content : '';
  const reply =
    `This is a **mock reply** (\`MOCK_OLLAMA=1\`). You asked: "${question}". ` +
    'With a real Ollama backend, this answer streams live from the remote model, ' +
    'grounded by whatever the RAG pipeline retrieved from the knowledge base.';

  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      for (const word of reply.split(' ')) {
        controller.enqueue(
          encoder.encode(
            JSON.stringify({ message: { role: 'assistant', content: word + ' ' }, done: false }) + '\n'
          )
        );
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      controller.enqueue(encoder.encode(JSON.stringify({ done: true }) + '\n'));
      controller.close();
    },
  });
}

export async function tags() {
  return { models: [{ name: 'mock-chat-model' }, { name: 'mock-embed-model' }] };
}
