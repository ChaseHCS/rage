import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createRag } from './rag.js';
import { buildSystemPrompt } from './prompt.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const useMock = process.env.MOCK_OLLAMA === '1';
const ollama = useMock ? await import('./mock.js') : await import('./ollama.js');

const app = express();
app.set('trust proxy', 1); // one hop (Render/Fly/Caddy) — keeps req.ip real for the rate limiter
app.use(helmet());
app.use(express.json({ limit: '1mb' }));

const knowledgeDir = path.join(__dirname, '..', 'knowledge');
const rag = await createRag({ knowledgeDir, embed: ollama.embed });

// Re-embed when knowledge files change (debounced — editors fire bursts of events)
let reloadTimer = null;
fs.watch(knowledgeDir, (_event, filename) => {
  if (!filename || !filename.endsWith('.md')) return;
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    console.log('[rag] knowledge changed, reloading…');
    rag.reload().catch((err) => console.error('[rag] reload failed:', err.message));
  }, 500);
});

app.get('/api/health', async (_req, res) => {
  let ollamaStatus;
  try {
    const t = await ollama.tags();
    ollamaStatus = { ok: true, models: (t.models || []).map((m) => m.name) };
  } catch (err) {
    ollamaStatus = { ok: false, error: err.message };
  }
  res.json({
    mock: useMock,
    ollama: ollamaStatus,
    rag: rag.status(),
    chatModel: process.env.CHAT_MODEL || 'llama3.1:8b',
    embedModel: process.env.EMBED_MODEL || 'nomic-embed-text',
  });
});

const chatLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'too many requests — slow down a little' },
});

// Ollama (and Ollama Cloud's free tier) effectively serializes generation;
// beyond a couple of concurrent streams everyone just queues. Fail fast instead.
const MAX_CONCURRENT_STREAMS = Number(process.env.MAX_CONCURRENT_STREAMS) || 3;
let activeStreams = 0;

app.post('/api/chat', chatLimiter, async (req, res) => {
  try {
    const { messages } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'body must be { messages: [{role, content}, ...] }' });
    }

    // Validate BEFORE anything touches message content — a malformed entry
    // (e.g. content: 123) must be a 400, never a 500.
    const validMessages = messages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: m.content }));

    const lastUser = [...validMessages].reverse().find((m) => m.role === 'user');
    if (!lastUser) {
      return res.status(400).json({ error: 'messages must include a valid user message' });
    }

    if (activeStreams >= MAX_CONCURRENT_STREAMS) {
      return res.status(429).json({ error: 'the bot is busy — try again in a moment' });
    }
    activeStreams++;

    // A dead client socket must never take the process down.
    res.on('error', () => {});

    try {
      const context = await rag.retrieve(lastUser.content, 4);
      const ollamaMessages = [
        { role: 'system', content: buildSystemPrompt(context) },
        ...validMessages,
      ];

      res.setHeader('Content-Type', 'application/x-ndjson');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      let upstream;
      try {
        upstream = await ollama.chatStream(ollamaMessages);
      } catch (err) {
        console.error('[chat] upstream connect failed:', err.message);
        res.write(JSON.stringify({ error: 'failed to reach the model — try again later' }) + '\n');
        return;
      }

      const reader = upstream.getReader();
      req.on('close', () => reader.cancel().catch(() => {}));

      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done || res.destroyed) break;
          buffer += decoder.decode(value, { stream: true });

          let idx;
          while ((idx = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, idx).trim();
            buffer = buffer.slice(idx + 1);
            if (!line) continue;
            try {
              const json = JSON.parse(line);
              const token = json.message?.content;
              if (token && !res.destroyed) res.write(JSON.stringify({ content: token }) + '\n');
              if (json.done && !res.destroyed) res.write(JSON.stringify({ done: true }) + '\n');
            } catch {
              // ignore malformed keep-alive lines from upstream
            }
          }
        }
      } catch (err) {
        console.error('[chat] stream interrupted:', err.message);
        if (!res.destroyed) {
          res.write(JSON.stringify({ error: 'the stream was interrupted — try again' }) + '\n');
        }
      }
    } finally {
      activeStreams--;
      if (!res.destroyed) res.end();
    }
  } catch (err) {
    console.error('[chat] handler error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'internal error' });
    } else if (!res.destroyed) {
      try {
        res.write(JSON.stringify({ error: 'internal error' }) + '\n');
        res.end();
      } catch {
        // socket already dead — nothing to do
      }
    }
  }
});

// Unknown API routes must 404 as JSON, not fall through to the SPA.
app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));

// Serve the built client in production (npm run build && npm start)
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port} (mock=${useMock})`);
});
