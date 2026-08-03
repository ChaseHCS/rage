# PLAN — deployment action checklist

## Phase 0 — Accounts (owner, ~20 min)

- [ ] **AWS account** (credit/debit card required) — starts on the 6-month Free plan
- [ ] Install **AWS CLI**, run `aws configure` with an IAM user (least-privilege policy provided in `scripts/aws-setup.md`)
- [ ] Create a **$1 AWS Budget alarm** (guardrail since a card is on file)
- [ ] **Ollama account** → create API key at https://ollama.com/settings/keys

## Phase 1 — Code prep (agent)

- [ ] `.gitignore` (`node_modules/`, `.env`, `dist/`) + initial commit
- [ ] Client `VITE_API_URL` support in `useChat` (defaults to same-origin; local dev unchanged)
- [ ] Extract `server/src/streamChat.js` (shared "pipe Ollama stream → NDJSON" logic)
- [ ] Write `server/src/lambda.js` — streaming Function-URL entry reusing `rag.js` / `prompt.js` / `ollama.js` (health + chat, concurrency guard)
- [ ] `scripts/deploy-frontend.sh` (build + S3 sync + CloudFront invalidation)
- [ ] `scripts/deploy-backend.sh` (zip + `aws lambda update-function-code`)
- [ ] `scripts/aws-setup.md` — one-time walkthrough: S3 bucket, CloudFront Free-plan distribution, Lambda + Function URL with CORS, IAM policy JSON, budget alarm
- [ ] `.env.example` additions: `ALLOWED_ORIGIN`, `VITE_API_URL`
- [ ] Re-verify locally: Express flow regression tests + invoke `lambda.js` directly with mock events

## Phase 2 — Deploy (owner runs scripts / follows walkthrough)

- [ ] Backend: `deploy-backend.sh` → Lambda + Function URL (CORS restricted to the CloudFront origin)
  - Env vars: `OLLAMA_BASE_URL=https://ollama.com`, `OLLAMA_API_KEY=<key>`, `CHAT_MODEL=gpt-oss:20b`, `BOT_NAME=<owner name>`
- [ ] Frontend: `VITE_API_URL=<function-url> deploy-frontend.sh` → S3 + CloudFront Free plan
- [ ] Send the CloudFront URL to the agent → **live end-to-end verification** (health, streaming, RAG mode, abuse guards)

## Phase 3 — The art (owner)

- [ ] Fill `server/knowledge/*.md` with real bio / projects / interests / FAQ content
- [ ] After knowledge edits: rerun `deploy-backend.sh` (embeddings rebuild at cold start)
- [ ] Optional: personalize ASCII art + intro line in `client/src/components/AsciiHeader.jsx`

## Later (optional)

- [ ] Domain via Route 53 (DNS + TLS included in the CloudFront Free plan)
- [ ] Ollama Pro ($20/mo, 50x quota) if the free tier runs out
- [ ] WAF rate-based rule in front of the API if abuse appears
- [ ] Convert AWS account to Paid plan before the 6-month Free plan ends (stack stays ~$0 via Always Free + $0 flat plan)
