# BidForge — Human-in-the-loop federal capture

**AI grades and drafts. Humans pursue, review, sign, and send.**

## Workflow

1. **AI finds & grades** opportunities (deal-shape + model-fit score + cert gate)
2. **Human** chooses **Pursue** or **No-bid** from the grade
3. **Human** completes structure / quotes / margin (and Library past performance)
4. **AI drafts** proposal volumes (shred → matrix → storyboard → grounded draft → critic)
5. **Human** reviews, edits, improves → **signs and submits** outside the app
6. Optional: mark **submitted** / **awarded** → admin P&L

## Run (live SAM.gov)

Requires **Node 18+**. The local server serves the SPA and proxies SAM.gov so the API key never reaches the browser.

```bash
# 1. Configure key (once)
cp .env.example .env
# Edit .env and set SAM_API_KEY=SAM-...

# 2. Start (static app + /api/sam/* proxy)
npm start
```

Open **http://127.0.0.1:8080**

- **Source = Live SAM.gov** — title search against production Opportunities API v2
- **Source = Demo data** — offline sample notices (no API calls)

### API endpoints (local proxy)

| Path | Purpose |
|------|---------|
| `GET /api/health` | Proxy + key status |
| `GET /api/sam/search?title=&state=&postedDays=&limit=` | Search + map to BidForge shape |
| `GET /api/sam/description/:noticeId` | Notice description text (HTML stripped) |

### Static-only (demo, no SAM)

```bash
cd app && python -m http.server 8080
```

`localStorage` key: `bidforge-v4`

## Pipeline stages

`graded` → `pursue` | `no-bid` → `drafting` → `review` → `submitted` → `awarded` → `admin`

## Not autonomous submission

The app never sends proposals to the Government. Authorized humans remain responsible for truth, price, and signatures.

## Agent context

See [AGENT_BRIEF.md](./AGENT_BRIEF.md) for product thesis, scoring rubric, and invariants.
