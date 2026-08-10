# BidForge — Human-in-the-loop federal capture

**AI grades and drafts. Humans pursue, review, sign, and send.**

## Workflow

1. **AI finds & grades** opportunities (deal-shape + model-fit score + cert gate)
2. **Human** chooses **Pursue** or **No-bid** from the grade
3. **Human** completes structure / quotes / margin (and Library past performance)
4. **AI drafts** proposal volumes (shred → matrix → storyboard → grounded draft → critic)
5. **Human** reviews, edits, improves → **signs and submits** outside the app
6. Optional: mark **submitted** / **awarded** → admin P&L

## Run

```bash
cd app && python3 -m http.server 8080
```

`localStorage` key: `bidforge-v4`

## Pipeline stages

`graded` → `pursue` | `no-bid` → `drafting` → `review` → `submitted` → `awarded` → `admin`

## Not autonomous submission

The app never sends proposals to the Government. Authorized humans remain responsible for truth, price, and signatures.
