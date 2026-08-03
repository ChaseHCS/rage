# SUMMARY — "rage"

## What it is

An art-project website where visitors chat with a bot that answers **as the site owner, in first person**, grounded by RAG over markdown notes about them. opencode-style terminal UI. Token-by-token streaming. Target cost: **$0/month**.

## Codebase (npm workspaces monorepo)

### `server/` — Node 20 + Express 4 (ESM)

- `src/index.js` — `POST /api/chat` (input-validated, rate-limited 10 req/min/IP, max 3 concurrent streams, NDJSON streaming, disconnect-proof), `GET /api/health`, helmet security headers, JSON 404s, serves the built client in production, auto re-embeds when knowledge files change (`fs.watch`, debounced)
- `src/ollama.js` — remote Ollama client: `OLLAMA_API_KEY` Bearer auth (Ollama Cloud ready), timeouts (10s tags / 30s embed / 120s chat), batch embeddings with memoized legacy-endpoint fallback
- `src/rag.js` — markdown chunking (CRLF-safe, ~500 chars, oversized paragraphs split at sentence boundaries, nearest heading prepended), embeddings + cosine top-4 retrieval, keyword-overlap fallback when embedding is unavailable
- `src/prompt.js` — first-person persona system prompt with anti-prompt-injection rule, fed with retrieved context
- `src/mock.js` — full mock Ollama for offline development (`MOCK_OLLAMA=1`)
- `knowledge/` — `bio.md`, `projects.md`, `interests.md`, `faq.md` (**placeholders — owner's writing goes here**)

### `client/` — Vite + React 18

- Terminal aesthetic: dark panel, ASCII-art header + intro line, `>` user / `●` bot messages, blinking `▋` cursor while streaming, markdown rendering (react-markdown, no raw HTML)
- Controls: Enter to send, Shift+Enter for newline, global Esc to stop, `clear` button
- State: localStorage persistence (20-message cap, shape-validated on load, written only when streaming ends), memoized message components

## Quality status

- Full code review (subagent) found 1 critical + 4 major issues — **all fixed and verified**: malformed-request process crash, client-disconnect process crash, missing upstream timeouts, no rate limiting, CRLF chunking bug, plus a polish batch (memoization, storage validation, a11y, security headers)
- Verified live: streaming, 400/429 paths, mid-stream disconnect survival, knowledge watch-reload, chunking unit tests, clean production build

## Hosting decisions (final)

| Layer | Choice | Cost |
|---|---|---|
| Model | **Ollama Cloud** free tier (`OLLAMA_API_KEY` Bearer auth) | $0 (shared quota, 1 concurrent) |
| Frontend | **AWS S3 + CloudFront $0 flat-rate plan** (5GB S3 included, TLS, Route 53 DNS, basic WAF, 1M req + 100GB/mo, **no overage charges**) | $0, hard-capped |
| Backend | **AWS Lambda + Function URL** (response streaming, Always Free 1M req/mo) — small `lambda.js` entry reusing existing dependency-free modules | $0 at trickle |
| Domain | none for now (`*.cloudfront.net`); Free plan includes Route 53 + TLS when ready | — |

**AWS account note:** new accounts start on a 6-month Free plan (up to $200 credits; account closes unless converted to Paid). On the Paid plan this stack still costs ~$0 (Always Free Lambda + $0 CloudFront flat plan). A **$1 budget alarm** is recommended since a card is on file.

## RAG on Lambda

Knowledge files are bundled in the deployment zip; embeddings are built at cold start via Ollama Cloud `/api/embed` if supported, otherwise the existing keyword-overlap fallback engages automatically. Updating knowledge = rerun the backend deploy script.

## Open items (not yet built)

- `.gitignore` (`node_modules/`, `.env`, `dist/`) + initial commit
- Client `VITE_API_URL` env support (defaults to same-origin; local dev unchanged)
- Shared `streamChat.js` extraction (used by Express route and Lambda entry)
- `server/src/lambda.js` — streaming Function-URL entry (health + chat, concurrency guard)
- `scripts/deploy-frontend.sh`, `scripts/deploy-backend.sh`, `scripts/aws-setup.md` walkthrough (incl. least-privilege IAM policy, budget alarm)
- `.env.example` additions: `ALLOWED_ORIGIN`, `VITE_API_URL`
