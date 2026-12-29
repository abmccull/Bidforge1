# BidForge — Agent Brief

Copy this into your local coding agent as project context.

---

## 1. Purpose

**BidForge** is an **internal, human-in-the-loop** tool for a **light-prime federal contracting business**.

**Business model:** Win as small-business prime → subcontract trades / light ops / source supply at markup → keep PM, QC, admin → take the spread. Owner does **not** self-perform most field work.

**Intended loop:**

1. **AI** finds & grades fit opportunities  
2. **Human** chooses Pursue or No-bid  
3. **Human** structures workshare, quotes, margin  
4. **AI** drafts proposal volumes (matrix-grounded, evidence-cited)  
5. **Human** reviews, edits, signs, submits (outside the app)  
6. Optional post-award admin / P&L  

The app **never** submits proposals to the Government.

---

## 2. Tech stack & how to run

| Item | Detail |
|------|--------|
| Architecture | **Static SPA** — no build step, no framework runtime |
| Language | Vanilla ES modules |
| UI | Imperative DOM (`main.js`); no React/Vue in the working app |
| State | `localStorage` key **`bidforge-v4`** |
| Styling | `styles.css` (custom + utility-ish classes) |
| Run (live SAM) | `npm start` → `http://127.0.0.1:8080` (serves `app/` + SAM proxy) |
| Run (demo only) | `cd app && python3 -m http.server 8080` |
| SAM key | Server-only via `.env` → `SAM_API_KEY` (never in client) |

**Ignore:** leftover `node_modules` / aborted Vite scaffold under repo root if present. **SPA source of truth is `app/`.** Proxy is `server/index.js`.

Entry: `app/index.html` → `main.js`. Live search: `app/sam.js` → `GET /api/sam/search`.

---

## 3. Directory structure

```
bidforge/
├── README.md
├── .gitignore
└── app/
    ├── index.html          # shell, loads main.js as module
    ├── styles.css
    ├── main.js             # routing, all primary UI, ~48k
    ├── store.js            # createStore + persist
    ├── data.js             # DEMO_OPPORTUNITIES, stages, option lists
    ├── core.js             # deal-shape, weighted modelScore, breakdown, margin, heuristic analysis/bid pkg
    ├── compliance.js       # company capture checklist (LOS/NMR/etc.)
    ├── admin.js            # post-award costs/invoices/P&L
    ├── library.js          # past performance + capability evidence IDs
    ├── shred.js            # solicitation text → requirements/factors/volumes
    ├── proposal-engine.js  # matrix, storyboard, volumes, critic, full pipeline
    ├── proposal-ui.js      # Library page + AI Proposal workspace UI
    └── (no tests, no server, no package.json required for run)
```

---

## 4. Module responsibilities

### `store.js`
- Profile, pipeline stages, saved IDs, breakdowns, margins, quotes, analyses, packages, bench, admin, **library**, **proposals**, **solicitationTexts**
- Persist/load with migration from older keys (`bidforge-v3`, `v2`)

### `data.js`
- ~8 demo SAM-like notices (flooring, paint, janitorial, MRO, F&I, shuttle, grounds, heavy IT)
- `PIPELINE_STAGES`: `graded | pursue | no-bid | drafting | review | submitted | awarded | admin`
- Trade/supply/delivery mode option lists

### `core.js` (critical)
- **`classifyDealShape`**: trade-sub, light-ops, supply, furnish-install, hybrid, heavy, unknown  
- **`modelScore`**: **weighted 0–100** categories (see §5)  
- **`estimateContractValue`**: parse `$220k`, `$12M–$18M`, ceilings from text  
- Work breakdown templates, margin math, cert gate helpers, heuristic analysis + simple bid package  

### `compliance.js`
- Guided Yes/No/N/A checklist by shape + set-aside (eligibility, LOS, NMR, ostensible sub, wages, bonding, quotes)

### `library.js` / proposal path
- Past performance records with stable IDs (`PP-FLOOR01`)  
- Capability IDs (`CAP-PM`, `CAP-QC`, `CAP-SUB`)  
- Proposal drafts **must only cite these IDs** (no invented contracts)

### `shred.js` + `proposal-engine.js`
- Paste RFP text or **synthesize** L/M/C-style text from notice  
- Build compliance matrix, storyboard (win themes per Section M factor), technical/management/PP/price volumes, critic readiness score  
- `runFullProposalPipeline(...)` is the single entry for “AI draft”

### `main.js`
- Routes: home, pipeline, **library**, bench, profile, opportunity  
- Opportunity tabs: overview (score breakdown), structure, quotes, margin, compliance, analysis, bid package, **AI Proposal**, admin/P&L  
- Human actions: **Pursue / No-bid / AI analyze / AI draft proposal**

### `proposal-ui.js`
- Library CRUD UI  
- Proposal workspace: run pipeline, readiness, matrix, storyboard, volume previews, mark review/submitted  

---

## 5. Scoring rubric (model fit)

**Not** win probability against competitors. **Pursuit priority** for light-prime SMB model.

Each category **0–100**, then:

| Category | Weight |
|----------|--------|
| Delivery fit (shape vs profile modes) | 25% |
| Capability overlap (trade/supply tags) | 15% |
| Eligibility (set-aside vs active certs) | 15% |
| **Economics / contract size** | **20%** |
| Practicality (setup + deadline + geo) | 15% |
| Compliance risk | 10% |

**Economics defaults** (profile-tunable):
- Ideal band: **$75k–$750k** → high score  
- Acceptable: **$25k–$2M**  
- Too small / enterprise (e.g. **~$15M** IT) → low score  
- Unknown size → neutral **55**

Demo pattern: facilities ~$200–750k score **~70–90**; heavy $15M cloud **~26**.

Exports: `scoreCategories`, `estimatedValue` on enriched opportunities.

---

## 6. Product strengths

1. **Clear thesis** — light-prime / sub / markup encoded in shape, structure, narrative constraints  
2. **Weighted multi-factor scoring** including **contract size**  
3. **Cert gates** — hide set-asides you aren’t certified for  
4. **Workshare-first design** — prime/sub/buy/hire lines drive margin, compliance, and proposal wording  
5. **Quotes → margin roll-up** with walk-away  
6. **Proposal pipeline architecture** is correct: shred → matrix → storyboard → evidence-grounded volumes → critic (even if generators are template-based)  
7. **Human-in-the-loop stages** match real federal process  
8. **Post-award admin P&L** closes the “spread” loop  
9. **Zero-deps runnable** static app — easy to open and extend  
10. **Honest disclaimers** — internal drafts only; no fake autonomous award  

---

## 7. Gaps & technical debt (prioritize for agent work)

### P0 — Real capture data
- **Live SAM.gov API** — `server/index.js` proxy + `app/sam.js` client; demo remains as offline fallback  
- No attachment / full solicitation PDF ingest (only paste text, synthetic RFP, or SAM description HTML)  

### P0 — Real AI writing
- Proposal volumes are **structured templates + library cites**, not live LLM (Grok/xAI)  
- Should keep **matrix + evidence-ID constraints** when wiring a model; do not free-generate past performance  

### P1 — Proposal quality
- Matrix “addressed” detection is crude keyword overlap  
- No true Section L format enforcement (fonts, page limits, volume packaging)  
- Export is **markdown**, not DOCX/PDF submission package  
- No CLIN-aligned pricing spreadsheet  

### P1 — Product hardening
- `main.js` is a large monolith — split routes/components  
- No tests  
- No auth / multi-device sync (localStorage only)  
- Demo data value strings inconsistent (some notices lack parseable $ → neutral economics)  

### P2 — Business features
- No competitor/incumbent intelligence  
- No formal color-team comment workflow beyond stages  
- Bench rate cards exist but aren’t fully auto-applied into every line  
- GitHub push from Grok blocked historically (user may push from local)  

### Non-goals / constraints
- Do **not** auto-submit to SAM or claim autonomous wins  
- Do **not** invent past performance numbers  
- Light-prime narrative must not claim prime self-performs sub/buy lines  

---

## 8. Suggested implementation order for a coding agent

1. **SAM search service** (Node/edge proxy + API key) → replace `DEMO_OPPORTUNITIES` fetch path; keep enrich/score client-side or move score server-side  
2. **Solicitation document upload** → PDF text extract → feed `shredSolicitation`  
3. **LLM draft layer** behind `generateVolumes`: system prompt = matrix rows + library JSON + workshare + “only cite evidence IDs”  
4. **DOCX export** of volumes + matrix  
5. **Refactor** `main.js` into route modules; add minimal test suite for `modelScore` + `estimateContractValue` + shred  
6. Optional: Vite/React only if productizing; not required for MVP  

---

## 9. Key invariants (do not break)

- Model score is **weighted categories 0–100**, including **economics**  
- Pipeline: grade → human pursue/no-bid → draft → human review → human submit  
- Proposal claims require **Library evidence IDs** or explicit `NEEDS_HUMAN`  
- Structure owners (`prime|sub|buy|hire`) constrain what technical approach may claim  
- Persistence key `bidforge-v4` (migrate carefully if changing schema)  

---

## 10. Profile fields that drive behavior

- `deliveryModes`, `tradeCategories`, `supplyCategories`  
- `certifications[].status` (`active` | `planned` | `none` | `expired`)  
- `preferredStates`, `state`  
- `minContractValue`, `maxContractValue`, `idealContractValueLow/High`  
- `targetLaborMarginPct`, `maxSetupCapital`, `defaultPmHours/Rate`  
- `companyName`, capabilities, pastPerformance text (secondary to Library records)  

---

## 11. One-line summary for the agent

> **BidForge is a static ES-module SPA that ranks federal-like opportunities for a light-prime/subcontractor business, structures workshare and margin, and runs a matrix-driven proposal drafting pipeline; humans decide pursue and own final submit. Next critical work: live SAM + real LLM drafts under evidence constraints, not a rewrite of the thesis.**

Flooring capture research for Plank & Go lives in [`docs/research/federal-flooring-opportunities-2026-12.md`](./docs/research/federal-flooring-opportunities-2026-12.md). Saved NAICS/PSC filters and the flooring scope checklist load from `app/capture-ui.js` (separate `localStorage` keys `bidforge-capture-filters-v1` and `bidforge-flooring-scope-v1`).
