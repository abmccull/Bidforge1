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

## Commercial Bid Desk (Plank & Go LLC)

Open **Bid desk** in the nav. This mode is for private commercial GC invitations and CSI Division 09 spec books, not SAM.gov.

1. Paste or upload invitation + spec text, or **Load demo package**
2. Run bid desk
3. Review the scope checklist, draft GC RFIs, compliance matrix, and scope letter
4. Alec prices the placeholders, edits, and sends outside the app

Commercial drafts live under `localStorage` key `bidforge-commercial-v1`. Pricing is never invented. The app never submits bids or emails the GC.

## Tests

Local Node tests only (no live SAM.gov calls, no deploy):

```bash
npm test
```

Coverage includes SAM proxy validation/caching/key isolation, static path traversal, shred, proposal engine, capture compliance, and the review-package export.

## Review package export

After an AI proposal run, download the compliance matrix and proposal outline as Markdown or DOCX-friendly HTML. Both files include a human-review checklist. BidForge never submits to the Government.


## Pipeline stages

`graded` → `pursue` | `no-bid` → `drafting` → `review` → `submitted` → `awarded` → `admin`

## Not autonomous submission

The app never sends proposals to the Government or commercial GC bids. Authorized humans remain responsible for truth, price, and signatures.

## Agent context

See [AGENT_BRIEF.md](./AGENT_BRIEF.md) for product thesis, scoring rubric, and invariants.
