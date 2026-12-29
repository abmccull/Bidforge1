import { DEMO_OPPORTUNITIES, DELIVERY_MODES, PIPELINE_STAGES, TRADE_OPTIONS, SUPPLY_OPTIONS } from "./data.js";
import {
  enrichOpportunity,
  buildWorkBreakdown,
  computeMargin,
  assessCompliance,
  heuristicAnalysis,
  heuristicBidPackage,
  formatMoney,
  formatDate,
  daysUntil,
  certAllowsSetAside,
  marginFromBreakdownAndQuotes,
} from "./core.js";
import { createStore } from "./store.js";
import { buildComplianceChecklist, complianceScore } from "./compliance.js";
import {
  exportComplianceAndOutlineMarkdown,
  exportComplianceAndOutlineHtml,
} from "./export.js";
import { emptyAdmin, computePL, addCostLine, addInvoiceLine } from "./admin.js";
import { createProposalUI } from "./proposal-ui.js";
import { searchSam, fetchSamDescription, checkSamHealth } from "./sam.js";
import { createCommercialUI } from "./commercial/ui.js";

const root = document.getElementById("root");
const store = createStore(render);

/** @type {{ keywords?: string, shape?: string, minScore?: string|number, hideHeavy?: boolean, certGate?: boolean, state?: string, postedDays?: number }} */
let lastFilters = { hideHeavy: true, certGate: true, postedDays: 30 };

let _proposalUI = null;
function getProposalUI() {
  if (!_proposalUI) {
    _proposalUI = createProposalUI({
      el,
      escapeHtml,
      escapeAttr,
      downloadText,
      store,
    });
  }
  return _proposalUI;
}

let _commercialUI = null;
function getCommercialUI() {
  if (!_commercialUI) {
    _commercialUI = createCommercialUI({
      el,
      escapeHtml,
      downloadText,
      getLibrary: () => store.get().library,
      onChange: () => render(),
    });
  }
  return _commercialUI;
}

function applyClientFilters(list, filters, profile) {
  let out = list.slice();
  if (filters.shape && filters.shape !== "all") {
    out = out.filter((o) => o.dealShape === filters.shape);
  }
  if (filters.hideHeavy) out = out.filter((o) => o.dealShape !== "heavy");
  if (filters.minScore) out = out.filter((o) => (o.modelScore || 0) >= Number(filters.minScore));
  if (filters.certGate) out = out.filter((o) => certAllowsSetAside(o, profile));
  out.sort((a, b) => (b.modelScore || 0) - (a.modelScore || 0));
  return out;
}

function searchDemo(filters = {}) {
  const profile = store.get().profile;
  let list = DEMO_OPPORTUNITIES.map((o) => enrichOpportunity(o, profile));
  const q = (filters.keywords || "").trim().toLowerCase();
  if (q) {
    list = list.filter((o) =>
      `${o.title} ${o.descriptionText} ${o.agency}`.toLowerCase().includes(q) ||
      q.split(/\s+/).some((t) => t.length > 2 && `${o.title} ${o.descriptionText}`.toLowerCase().includes(t)),
    );
  }
  list = applyClientFilters(list, filters, profile);
  store.setResults(list, {
    source: "demo",
    message: "Demo opportunities (offline sample set).",
    loading: false,
    error: "",
    totalRecords: list.length,
  });
}

async function searchLiveSam(filters = {}) {
  const profile = store.get().profile;
  const keywords =
    (filters.keywords || "").trim() ||
    (profile.keywords || "").split(",")[0]?.trim() ||
    "flooring";

  store.setSearchMeta({ loading: true, error: "", message: `Searching SAM.gov for “${keywords}”…` });

  try {
    const { opportunities, totalRecords, meta } = await searchSam({
      keywords,
      state: filters.state || "",
      limit: 40,
      postedDays: filters.postedDays || 30,
      includeDescriptions: true,
      ptype: "o,k",
    });

    let list = opportunities.map((o) => enrichOpportunity(o, profile));
    list = applyClientFilters(list, filters, profile);

    const descN = opportunities.filter((o) => o.descriptionText).length;
    store.setResults(list, {
      source: "sam",
      loading: false,
      error: "",
      totalRecords,
      message: `Live SAM.gov · ${totalRecords} match(es) in posted window · ${list.length} after local filters · ${descN} with description text · ${meta.postedFrom || "?"}–${meta.postedTo || "?"}`,
    });
  } catch (e) {
    console.error(e);
    store.setResults([], {
      source: "sam",
      loading: false,
      error: e.message || "SAM search failed",
      message: "SAM search failed — check that `npm start` is running and SAM_API_KEY is set in .env",
      totalRecords: 0,
    });
  }
}

function search(filters = {}) {
  lastFilters = { ...lastFilters, ...filters };
  const source = store.get().searchSource || "sam";
  if (source === "demo") searchDemo(lastFilters);
  else searchLiveSam(lastFilters);
}

// Prefer live SAM when proxy is up; fall back to demo if not.
(async () => {
  const health = await checkSamHealth();
  if (!health.viaProxy || !health.samKeyConfigured) {
    if (store.get().searchSource === "sam") {
      store.setSearchSource(health.viaProxy ? "sam" : "demo");
    }
    if (!health.viaProxy) {
      store.setSearchMeta({
        message: "Static mode (no proxy). Using demo data. Run `npm start` for live SAM.gov.",
      });
      searchDemo(lastFilters);
      return;
    }
  }
  search(lastFilters);
})();

function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function scoreClass(n) {
  if (n >= 70) return "score-high";
  if (n >= 50) return "score-mid";
  return "score-low";
}

function shapeBadge(shape) {
  const map = {
    "trade-sub": "badge-primary",
    "light-ops": "badge-accent",
    supply: "badge-success",
    "furnish-install": "badge-primary",
    hybrid: "badge-accent",
    heavy: "badge-danger",
    unknown: "",
  };
  return `<span class="badge ${map[shape] || ""}">${shape}</span>`;
}

function render() {
  const s = store.get();
  root.innerHTML = "";
  root.appendChild(renderHeader(s));
  const main = document.createElement("main");
  if (s.route === "home") main.appendChild(renderHome(s));
  else if (s.route === "profile") main.appendChild(renderProfile(s));
  else if (s.route === "pipeline") main.appendChild(renderPipeline(s));
  else if (s.route === "library") main.appendChild(getProposalUI().renderLibrary(s));
  else if (s.route === "bench") main.appendChild(renderBench(s));
  else if (s.route === "opportunity") main.appendChild(renderOpportunity(s));
  else if (s.route === "bid-desk") main.appendChild(getCommercialUI().render(store));
  else main.appendChild(renderHome(s));
  root.appendChild(main);
}

function renderHeader(s) {
  const header = el(`<header class="app-header">
    <div class="app-header-inner">
      <div class="logo"><div class="logo-mark">BF</div><div>BidForge</div></div>
      <nav class="nav"></nav>
    </div>
  </header>`);
  const nav = header.querySelector(".nav");
  const items = [
    ["home", "Find deals"],
    ["bid-desk", "Bid desk"],
    ["pipeline", "Pipeline"],
    ["library", "Library"],
    ["bench", "Bench"],
    ["profile", "Profile"],
  ];
  for (const [id, label] of items) {
    const b = document.createElement("button");
    b.textContent = label;
    if (s.route === id || (s.route === "opportunity" && id === "home")) b.classList.add("active");
    b.onclick = () => store.navigate(id);
    nav.appendChild(b);
  }
  return header;
}

function renderHome(s) {
  const wrap = document.createElement("div");
  wrap.appendChild(el(`<section class="hero">
    <span class="badge badge-primary">Capture &amp; administer</span>
    <h1>Find federal work you can win as a light prime</h1>
    <p>Trade subs, light ops, supply markup, and furnish &amp; install — scored for model fit, structured into prime/sub/buy, priced for spread, and flagged for compliance.</p>
  </section>`));

  const src = s.searchSource || "sam";
  const meta = s.searchMeta || {};
  const filters = el(`<div class="card">
    <div class="toolbar">
      <label class="field grow">Keywords
        <input id="kw" placeholder="flooring, paint, janitorial, MRO…" />
      </label>
      <label class="field">Source
        <select id="source">
          <option value="sam">Live SAM.gov</option>
          <option value="demo">Demo data</option>
        </select>
      </label>
      <label class="field">State
        <input id="state" placeholder="UT" maxlength="2" style="text-transform:uppercase;width:4.5rem" />
      </label>
      <label class="field">Posted
        <select id="postedDays">
          <option value="14">14 days</option>
          <option value="30" selected>30 days</option>
          <option value="60">60 days</option>
          <option value="90">90 days</option>
        </select>
      </label>
      <label class="field">Deal shape
        <select id="shape">
          <option value="all">All shapes</option>
          <option value="trade-sub">Trade-sub</option>
          <option value="light-ops">Light ops</option>
          <option value="supply">Supply</option>
          <option value="furnish-install">Furnish &amp; install</option>
          <option value="hybrid">Hybrid</option>
          <option value="heavy">Heavy</option>
        </select>
      </label>
      <label class="field">Min model fit
        <select id="minScore">
          <option value="0">All</option>
          <option value="45">45+</option>
          <option value="60">60+</option>
          <option value="70">70+</option>
        </select>
      </label>
      <label class="field" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px">
        <input type="checkbox" id="hideHeavy" checked /> Hide heavy
      </label>
      <label class="field" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px">
        <input type="checkbox" id="certGate" checked /> Cert gate
      </label>
      <button class="btn btn-primary" id="searchBtn">${meta.loading ? "Searching…" : "Search"}</button>
    </div>
    <p class="small subtle mb-2" id="searchHint"></p>
  </div>`);

  const kw = filters.querySelector("#kw");
  const sourceEl = filters.querySelector("#source");
  const stateEl = filters.querySelector("#state");
  const postedEl = filters.querySelector("#postedDays");
  const shapeEl = filters.querySelector("#shape");
  const minEl = filters.querySelector("#minScore");
  const hideEl = filters.querySelector("#hideHeavy");
  const certEl = filters.querySelector("#certGate");
  const hint = filters.querySelector("#searchHint");

  sourceEl.value = src;
  if (lastFilters.keywords) kw.value = lastFilters.keywords;
  if (lastFilters.state) stateEl.value = lastFilters.state;
  if (lastFilters.postedDays) postedEl.value = String(lastFilters.postedDays);
  if (lastFilters.shape) shapeEl.value = lastFilters.shape;
  if (lastFilters.minScore != null) minEl.value = String(lastFilters.minScore);
  hideEl.checked = lastFilters.hideHeavy !== false;
  certEl.checked = lastFilters.certGate !== false;
  if (meta.loading) filters.querySelector("#searchBtn").disabled = true;

  hint.textContent = meta.error
    ? meta.error
    : meta.message ||
      (src === "sam"
        ? "Live SAM.gov via local proxy (key stays on server). Keywords map to SAM title search."
        : "Demo opportunities (offline sample set).");
  if (meta.error) hint.style.color = "var(--danger, #c44)";

  const run = () => {
    const nextSource = sourceEl.value === "demo" ? "demo" : "sam";
    if (nextSource !== store.get().searchSource) store.setSearchSource(nextSource);
    search({
      keywords: kw.value,
      state: stateEl.value.trim().toUpperCase(),
      postedDays: Number(postedEl.value) || 30,
      shape: shapeEl.value,
      minScore: minEl.value,
      hideHeavy: hideEl.checked,
      certGate: certEl.checked,
    });
  };
  filters.querySelector("#searchBtn").onclick = run;
  kw.addEventListener("keydown", (e) => e.key === "Enter" && run());
  sourceEl.onchange = () => {
    store.setSearchSource(sourceEl.value);
    run();
  };
  wrap.appendChild(filters);

  const list = document.createElement("div");
  list.className = "stack mt-4";
  const results = s.results;
  const totalHint =
    meta.totalRecords != null && meta.source === "sam"
      ? ` · SAM total ${meta.totalRecords}`
      : "";
  const status = el(`<div class="space-between mb-2">
    <div class="small muted"><strong style="color:var(--fg)">${results.length}</strong> opportunities · ranked by model fit · source <strong style="color:var(--fg)">${meta.source || src}</strong>${totalHint}${meta.loading ? " · loading…" : ""}</div>
  </div>`);
  list.appendChild(status);

  if (meta.loading && !results.length) {
    list.appendChild(el(`<div class="card empty">Querying SAM.gov…</div>`));
  } else if (!results.length) {
    list.appendChild(
      el(
        `<div class="card empty">${meta.error ? escapeHtml(meta.error) : "No matches. Clear filters, broaden keywords, or widen the posted window."}</div>`,
      ),
    );
  }
  for (const opp of results) {
    list.appendChild(renderOppCard(opp, s));
  }
  wrap.appendChild(list);
  return wrap;
}

function renderOppCard(opp, s) {
  const days = daysUntil(opp.responseDeadLine);
  const saved = s.savedIds.includes(opp.noticeId);
  const btn = el(`<button type="button" class="opp-card">
    <div class="score ${scoreClass(opp.modelScore || 0)}">${opp.modelScore ?? "—"}</div>
    <div style="min-width:0;flex:1">
      <h3></h3>
      <div class="chips"></div>
      <div class="meta"></div>
      <p class="small subtle mt-2" style="margin:8px 0 0"></p>
    </div>
  </button>`);
  btn.querySelector("h3").textContent = opp.title;
  const chips = btn.querySelector(".chips");
  chips.innerHTML = `${shapeBadge(opp.dealShape)} <span class="badge">${opp.type || "Notice"}</span>
    ${opp.typeOfSetAside ? `<span class="badge badge-primary">${opp.typeOfSetAside}</span>` : ""}
    ${opp.naicsCode ? `<span class="badge badge-accent">NAICS ${opp.naicsCode}</span>` : ""}
    ${saved ? `<span class="badge badge-success">In pipeline</span>` : ""}`;
  const est = opp.estimatedValue?.value;
  const estLabel = est != null ? (est >= 1e6 ? ` · ~$${(est/1e6).toFixed(1)}M` : ` · ~$${Math.round(est/1e3)}k`) : "";
  btn.querySelector(".meta").textContent = `${opp.agency || ""} · ${[opp.city, opp.state].filter(Boolean).join(", ")} · Due ${formatDate(opp.responseDeadLine)}${days != null && days >= 0 ? ` (${days}d)` : ""}${estLabel}`;
  btn.querySelector("p").textContent = (opp.modelScoreReasons || []).slice(0, 2).join(" · ");
  if (opp.source === "sam") {
    chips.innerHTML += ` <span class="badge">SAM</span>`;
  }
  btn.onclick = () => {
    store.navigate("opportunity", opp.noticeId);
    ensureDescription(opp);
  };
  return btn;
}

function getOpp(s, id) {
  const cached = s.oppCache?.[id] || s.results.find((o) => o.noticeId === id);
  if (cached) return cached;
  const raw = DEMO_OPPORTUNITIES.find((o) => o.noticeId === id);
  return raw ? enrichOpportunity(raw, s.profile) : null;
}

/** If SAM notice has no description yet, pull it for better scoring / proposal shred. */
async function ensureDescription(opp) {
  if (!opp || opp.source !== "sam" || (opp.descriptionText && opp.descriptionText.length > 40)) {
    return opp;
  }
  try {
    const text = await fetchSamDescription(opp.noticeId);
    if (!text) return opp;
    const profile = store.get().profile;
    const enriched = enrichOpportunity({ ...opp, descriptionText: text }, profile);
    store.cacheOpportunity(enriched);
    return enriched;
  } catch (e) {
    console.warn("description fetch failed", e);
    return opp;
  }
}

function renderOpportunity(s) {
  const opp = getOpp(s, s.selectedId);
  const wrap = document.createElement("div");
  if (!opp) {
    wrap.appendChild(el(`<div class="card empty">Opportunity not found. <button class="btn btn-secondary" id="back">Back</button></div>`));
    wrap.querySelector("#back").onclick = () => store.navigate("home");
    return wrap;
  }

  let breakdown = s.breakdowns[opp.noticeId];
  if (!breakdown) {
    breakdown = buildWorkBreakdown(opp, opp.dealShape);
    store.setBreakdown(opp.noticeId, breakdown);
    breakdown = store.get().breakdowns[opp.noticeId];
  }

  const compliance = assessCompliance(opp, opp.dealShape, breakdown);
  const saved = s.savedIds.includes(opp.noticeId);
  const stage = s.stages[opp.noticeId] || "identified";

  wrap.appendChild(el(`<button class="btn btn-ghost" id="back">← Back to search</button>`));
  wrap.querySelector("#back").onclick = () => store.navigate("home");

  const head = el(`<div class="space-between mt-3" style="align-items:flex-start">
    <div style="min-width:0;flex:1">
      <div class="chips mb-2" id="chips"></div>
      <h1 style="margin:0 0 8px;font-size:1.35rem;letter-spacing:-0.02em"></h1>
      <div class="meta" id="meta"></div>
    </div>
    <div class="stack" style="align-items:flex-end">
      <div class="score ${scoreClass(opp.modelScore || 0)}" style="width:56px;height:56px;font-size:16px">${opp.modelScore}</div>
      <span class="small subtle">model fit</span>
    </div>
  </div>`);
  head.querySelector("h1").textContent = opp.title;
  head.querySelector("#chips").innerHTML = `${shapeBadge(opp.dealShape)}
    <span class="badge">${opp.type}</span>
    ${opp.typeOfSetAside ? `<span class="badge badge-primary">${opp.typeOfSetAsideDescription || opp.typeOfSetAside}</span>` : ""}`;
  head.querySelector("#meta").textContent = `${opp.agency} · ${formatDate(opp.postedDate)} → due ${formatDate(opp.responseDeadLine)} · ${opp.solicitationNumber || opp.noticeId}`;
  wrap.appendChild(head);

  // Ensure graded when opened
  if (!s.stages[opp.noticeId] && saved) store.setStage(opp.noticeId, "graded");

  const gradeLabel = opp.modelScore >= 70 ? "Strong fit" : opp.modelScore >= 50 ? "Conditional" : "Weak fit";
  const gradeClass = opp.modelScore >= 70 ? "ok-box" : opp.modelScore >= 50 ? "warn-box" : "danger-box";

  const actions = el(`<div class="card mt-3">
    <div class="${gradeClass}" style="margin-bottom:12px">
      <strong>AI grade: ${opp.modelScore}/100 — ${gradeLabel}</strong>
      <span class="small"> · Human decides pursue vs no-bid. AI drafts only after you pursue (or you force a draft).</span>
    </div>
    <div class="space-between">
      <div>
        <div style="font-weight:600;font-size:14px">Human-in-the-loop capture</div>
        <p class="small muted" style="margin:4px 0 0">1) Grade 2) You pursue/no-bid 3) AI drafts 4) You review &amp; edit 5) You sign &amp; send</p>
      </div>
      <div class="row gap-2">
        <button class="btn btn-secondary" id="toggleSave">${saved ? "In pipeline" : "Save / grade"}</button>
        <button class="btn btn-primary" id="pursue">Pursue</button>
        <button class="btn btn-secondary" id="nobid">No-bid</button>
        <select id="stage" class="btn btn-secondary" style="padding:8px 10px"></select>
        <button class="btn btn-secondary" id="analyze">AI analyze</button>
        <button class="btn btn-primary" id="draft">AI draft proposal</button>
      </div>
    </div>
  </div>`);
  const stageSel = actions.querySelector("#stage");
  for (const st of PIPELINE_STAGES) {
    const o = document.createElement("option");
    o.value = st;
    o.textContent = st;
    if (st === stage) o.selected = true;
    stageSel.appendChild(o);
  }
  stageSel.onchange = () => store.setStage(opp.noticeId, stageSel.value);
  actions.querySelector("#toggleSave").onclick = () => {
    store.toggleSaved(opp.noticeId);
    if (!store.get().stages[opp.noticeId] || store.get().stages[opp.noticeId] === "identified") {
      store.setStage(opp.noticeId, "graded");
    }
  };
  actions.querySelector("#pursue").onclick = () => {
    if (!store.get().savedIds.includes(opp.noticeId)) store.toggleSaved(opp.noticeId);
    store.setStage(opp.noticeId, "pursue");
    const a = heuristicAnalysis(opp, s.profile, opp, { modelScore: opp.modelScore, compliance });
    store.setAnalysis(opp.noticeId, a);
    alert("Marked Pursue. Complete Structure/Quotes/Margin, then AI draft proposal. You review before send.");
    store.setTab("structure");
  };
  actions.querySelector("#nobid").onclick = () => {
    if (!store.get().savedIds.includes(opp.noticeId)) store.toggleSaved(opp.noticeId);
    store.setStage(opp.noticeId, "no-bid");
    alert("Marked No-bid. No further proposal work required.");
  };
  actions.querySelector("#analyze").onclick = () => {
    const a = heuristicAnalysis(opp, s.profile, opp, { modelScore: opp.modelScore, compliance });
    store.setAnalysis(opp.noticeId, a);
    if (!store.get().stages[opp.noticeId]) store.setStage(opp.noticeId, "graded");
    store.setTab("analysis");
  };
  actions.querySelector("#draft").onclick = () => {
    // Quick legacy bid package + jump to AI proposal tab for full engine
    let a = store.get().analyses[opp.noticeId];
    if (!a) {
      a = heuristicAnalysis(opp, s.profile, opp, { modelScore: opp.modelScore, compliance });
      store.setAnalysis(opp.noticeId, a);
    }
    const bd = store.get().breakdowns[opp.noticeId] || breakdown;
    const pkg = heuristicBidPackage(opp, s.profile, a, bd);
    store.setPackage(opp.noticeId, pkg);
    const st = store.get().stages[opp.noticeId];
    if (st === "pursue" || st === "graded" || !st) store.setStage(opp.noticeId, "drafting");
    store.setTab("proposal");
  };
  wrap.appendChild(actions);

  // tabs
  const tabs = el(`<div class="tabs"></div>`);
  const tabDefs = [
    ["overview", "Overview"],
    ["structure", "Structure"],
    ["quotes", "Quotes"],
    ["margin", "Margin"],
    ["compliance", "Compliance"],
    ["analysis", "Analysis"],
    ["bid", "Bid package"],
    ["proposal", "AI Proposal"],
    ["admin", "Admin / P&L"],
  ];
  for (const [id, label] of tabDefs) {
    const b = document.createElement("button");
    b.textContent = label;
    if (s.tab === id) b.classList.add("active");
    b.onclick = () => store.setTab(id);
    tabs.appendChild(b);
  }
  wrap.appendChild(tabs);

  const body = document.createElement("div");
  body.className = "stack";

  if (s.tab === "overview") {
    const cats = opp.scoreCategories || {};
    const catRows = Object.values(cats).map((c) =>
      `<tr><td>${escapeHtml(c.label)}</td><td>${Math.round((c.weight||0)*100)}%</td><td><strong>${c.score}</strong>/100</td><td class="small subtle">contrib ${Math.round((c.score||0)*(c.weight||0))}</td></tr>`
    ).join("");
    body.appendChild(el(`<div class="card"><div class="section-title" style="margin-top:0">Model score breakdown (0–100 weighted)</div>
      ${catRows ? `<table class="table"><thead><tr><th>Category</th><th>Weight</th><th>Score</th><th>Contribution</th></tr></thead><tbody>${catRows}</tbody></table>` : "<p class='small muted'>Rescore by refreshing search.</p>"}
      <ul class="list-dot mt-3">${(opp.modelScoreReasons || []).map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul></div>`));
    body.appendChild(el(`<div class="card"><div class="section-title" style="margin-top:0">Project information</div>
      <pre class="pre">${escapeHtml(opp.descriptionText || "No description")}</pre></div>`));
    const poc = (opp.pointOfContact || []).map((c) => `<div class="small"><strong>${escapeHtml(c.fullName || "Contact")}</strong>${c.title ? ` · ${escapeHtml(c.title)}` : ""}${c.email ? `<br/><span class="subtle">${escapeHtml(c.email)}</span>` : ""}</div>`).join("");
    body.appendChild(el(`<div class="card"><div class="section-title" style="margin-top:0">Contacts</div>${poc || '<p class="muted small">None listed</p>'}</div>`));
  }

  if (s.tab === "structure") {
    body.appendChild(renderStructure(opp, breakdown));
  }
  if (s.tab === "quotes") {
    body.appendChild(renderQuotes(opp, breakdown, s));
  }
  if (s.tab === "margin") {
    body.appendChild(renderMargin(opp, s));
  }
  if (s.tab === "compliance") {
    body.appendChild(renderComplianceTab(opp, breakdown, s, compliance));
  }
  if (s.tab === "proposal") {
    body.appendChild(getProposalUI().renderProposalWorkspace(opp, s));
  }
  if (s.tab === "admin") {
    body.appendChild(renderAdmin(opp, s));
  }
  if (s.tab === "analysis") {
    const a = s.analyses[opp.noticeId];
    if (!a) body.appendChild(el(`<div class="card empty">No analysis yet. Click <strong>Analyze fit</strong>.</div>`));
    else {
      body.appendChild(el(`<div class="row gap-2 mb-2">
        <span class="badge ${a.goNoGo === "go" ? "badge-success" : a.goNoGo === "conditional" ? "badge-warning" : "badge-danger"}">${a.goNoGo.toUpperCase()}</span>
        <span class="badge badge-primary">AI suggests: ${(a.pursueRecommendation || a.goNoGo || "").replace(/_/g, " ")}</span>
        <span class="badge">Win probability: ${a.winProbability}</span>
      </div>`));
      body.appendChild(el(`<div class="card"><p class="small muted" style="margin:0">You decide pursue or no-bid. AI does not submit proposals.</p></div>`));
      body.appendChild(el(`<div class="card"><p class="pre">${escapeHtml(a.fitSummary)}</p></div>`));
      body.appendChild(el(`<div class="grid-2">
        <div class="card"><div class="section-title" style="margin-top:0">Strengths</div><ul class="list-dot">${a.strengths.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>
        <div class="card"><div class="section-title" style="margin-top:0">Gaps</div><ul class="list-dot">${a.gaps.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>
      </div>`));
      body.appendChild(el(`<div class="card"><div class="section-title" style="margin-top:0">Recommended actions</div><ul class="list-dot">${a.recommendedActions.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>`));
    }
  }
  if (s.tab === "bid") {
    const p = s.packages[opp.noticeId];
    if (!p) body.appendChild(el(`<div class="card empty">No bid package yet. Click <strong>Build bid package</strong>.</div>`));
    else {
      const dl = el(`<div class="space-between mb-2"><span class="small subtle">Generated ${formatDate(p.generatedAt)} · internal draft only</span>
        <button class="btn btn-secondary" id="dl">Download markdown</button></div>`);
      dl.querySelector("#dl").onclick = () => downloadText(`bid-${opp.noticeId}.md`, p.fullMarkdown);
      body.appendChild(dl);
      body.appendChild(sectionCard("Cover letter", p.coverLetter));
      body.appendChild(sectionCard("Executive summary", p.executiveSummary));
      body.appendChild(el(`<div class="card"><div class="section-title" style="margin-top:0">Win themes</div><ol class="list-dot">${p.winThemes.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol></div>`));
      body.appendChild(sectionCard("Technical approach", p.technicalApproach));
      body.appendChild(sectionCard("Pricing strategy", p.pricingStrategy));
      body.appendChild(sectionCard("Risks & mitigations", p.risksAndMitigations));
    }
  }

  wrap.appendChild(body);
  wrap.appendChild(el(`<p class="small subtle mt-4">Disclaimer: Drafts are for internal capture only. Verify against official SAM documents and have authorized officials review before any Government submission.</p>`));
  return wrap;
}

function sectionCard(title, text) {
  return el(`<div class="card"><div class="section-title" style="margin-top:0">${escapeHtml(title)}</div><pre class="pre">${escapeHtml(text)}</pre></div>`);
}

function renderStructure(opp, breakdown) {
  const card = el(`<div class="card">
    <div class="space-between mb-2">
      <div>
        <div style="font-weight:600">Work breakdown</div>
        <p class="small muted" style="margin:4px 0 0">Assign each line to prime, sub, buy, or hire — this drives margin, compliance, and proposal narrative.</p>
      </div>
      <button class="btn btn-secondary" id="regen">Reset from template</button>
    </div>
    <div style="overflow-x:auto">
      <table class="table" id="tbl"><thead><tr>
        <th>Description</th><th>Type</th><th>Owner</th><th>Trade / vendor hint</th><th>Est. cost</th>
      </tr></thead><tbody></tbody></table>
    </div>
  </div>`);

  const tbody = card.querySelector("tbody");
  const draw = (lines) => {
    tbody.innerHTML = "";
    lines.forEach((line, idx) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><input data-k="description" data-i="${idx}" value="${escapeAttr(line.description)}" /></td>
        <td><select data-k="category" data-i="${idx}">
          ${["labor", "material", "other"].map((c) => `<option value="${c}" ${line.category === c ? "selected" : ""}>${c}</option>`).join("")}
        </select></td>
        <td><select data-k="owner" data-i="${idx}">
          ${["prime", "sub", "buy", "hire"].map((c) => `<option value="${c}" ${line.owner === c ? "selected" : ""}>${c}</option>`).join("")}
        </select></td>
        <td><input data-k="tradeOrVendorHint" data-i="${idx}" value="${escapeAttr(line.tradeOrVendorHint || "")}" /></td>
        <td><input data-k="estCost" data-i="${idx}" value="${escapeAttr(String(line.estCost ?? ""))}" placeholder="0" /></td>`;
      tbody.appendChild(tr);
    });
    tbody.querySelectorAll("input, select").forEach((input) => {
      input.addEventListener("change", () => {
        const i = Number(input.getAttribute("data-i"));
        const k = input.getAttribute("data-k");
        const next = structuredClone(store.get().breakdowns[opp.noticeId] || lines);
        next[i] = { ...next[i], [k]: input.value };
        store.setBreakdown(opp.noticeId, next);
        if (store.get().stages[opp.noticeId] === "identified") store.setStage(opp.noticeId, "shaped");
      });
    });
  };
  draw(breakdown);
  card.querySelector("#regen").onclick = () => {
    const lines = buildWorkBreakdown(opp, opp.dealShape);
    store.setBreakdown(opp.noticeId, lines);
  };
  return card;
}

function renderMargin(opp, s) {
  const existing = s.margins[opp.noticeId] || {};
  const bd = s.breakdowns[opp.noticeId] || [];
  const sumEst = bd.reduce((n, l) => n + (parseFloat(l.estCost) || 0), 0);
  const card = el(`<div class="card">
    <div style="font-weight:600;margin-bottom:4px">Margin sketch</div>
    <p class="small muted mb-2">Estimate costs and apply your target fee. Defaults use profile margin targets.</p>
    <div class="grid-2">
      <label class="field">Labor cost ($)<input id="labor" type="number" value="${existing.laborCost ?? ""}" /></label>
      <label class="field">Material cost ($)<input id="material" type="number" value="${existing.materialCost ?? ""}" /></label>
      <label class="field">Other / vehicle / insurance ($)<input id="other" type="number" value="${existing.otherCost ?? ""}" /></label>
      <label class="field">Fee / margin %<input id="feePct" type="number" value="${existing.feePct ?? s.profile.targetLaborMarginPct ?? 18}" /></label>
    </div>
    <div class="row mt-3 gap-2">
      <button class="btn btn-primary" id="calc">Calculate</button>
      <button class="btn btn-secondary" id="fromBd">Pull sum from breakdown est. (${formatMoney(sumEst)})</button>
      <button class="btn btn-secondary" id="fromQuotes">Roll up quotes + estimates</button>
    </div>
    <div class="margin-grid mt-4" id="out"></div>
  </div>`);

  const show = (m) => {
    card.querySelector("#out").innerHTML = `
      <div class="margin-out"><div class="k">Total cost</div><div class="v">${formatMoney(m.totalCost)}</div></div>
      <div class="margin-out"><div class="k">Fee / spread</div><div class="v">${formatMoney(m.feeOrMargin)}</div></div>
      <div class="margin-out"><div class="k">Target bid</div><div class="v">${formatMoney(m.bidTarget)}</div></div>
      <div class="margin-out"><div class="k">Walk-away</div><div class="v">${formatMoney(m.walkAway)}</div></div>`;
  };
  if (existing.bidTarget != null) show(existing);

  card.querySelector("#calc").onclick = () => {
    const sketch = {
      laborCost: card.querySelector("#labor").value,
      materialCost: card.querySelector("#material").value,
      otherCost: card.querySelector("#other").value,
      feePct: card.querySelector("#feePct").value,
    };
    const m = computeMargin(sketch, s.profile);
    store.setMargin(opp.noticeId, { ...sketch, ...m });
    store.setStage(opp.noticeId, "priced");
    show(m);
  };
  card.querySelector("#fromBd").onclick = () => {
    const labor = bd.filter((l) => l.category === "labor").reduce((n, l) => n + (parseFloat(l.estCost) || 0), 0);
    const material = bd.filter((l) => l.category === "material").reduce((n, l) => n + (parseFloat(l.estCost) || 0), 0);
    const other = bd.filter((l) => l.category === "other").reduce((n, l) => n + (parseFloat(l.estCost) || 0), 0);
    card.querySelector("#labor").value = labor || "";
    card.querySelector("#material").value = material || "";
    card.querySelector("#other").value = other || sumEst || "";
  };
  const fromQ = card.querySelector("#fromQuotes");
  if (fromQ) fromQ.onclick = () => {
    const quotes = store.get().quotes[opp.noticeId] || {};
    const m = marginFromBreakdownAndQuotes(bd, quotes, s.profile);
    card.querySelector("#labor").value = m.laborCost || "";
    card.querySelector("#material").value = m.materialCost || "";
    card.querySelector("#other").value = m.otherCost || "";
    card.querySelector("#feePct").value = m.feePct ?? 18;
    store.setMargin(opp.noticeId, m);
    store.setStage(opp.noticeId, "priced");
    show(m);
  };
  return card;
}

function renderCompliance(compliance, opp) {
  const box = (level, title, text) => {
    const cls = level === "ok" ? "ok-box" : level === "warn" ? "warn-box" : "danger-box";
    return `<div class="${cls}"><strong>${title}:</strong> ${text}</div>`;
  };
  return el(`<div class="stack">
    ${box(compliance.losRisk, "Limitations on subcontracting", compliance.losRisk === "ok" ? "No automatic LOS flag from shape alone." : "Review workshare for services set-asides.")}
    ${box(compliance.nonmanufacturerRisk === "na" ? "ok" : compliance.nonmanufacturerRisk, "Nonmanufacturer rule", compliance.nonmanufacturerRisk === "na" ? "Not flagged as pure supply set-aside reseller path." : "Supply set-aside — confirm NMR before reseller pricing.")}
    ${box(compliance.ostensibleSubRisk, "Ostensible subcontractor", compliance.ostensibleSubRisk === "ok" ? "No automatic over-reliance flag." : "Heavy sub reliance — keep prime management real.")}
    <div class="card"><div class="section-title" style="margin-top:0">Notes</div><ul class="list-dot">${compliance.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul>
      <p class="small subtle mt-2">Set-aside on notice: ${escapeHtml(opp.typeOfSetAsideDescription || opp.typeOfSetAside || "n/a")}. These are operational flags, not legal advice.</p>
    </div>
  </div>`);
}

function renderPipeline(s) {
  const wrap = document.createElement("div");
  wrap.appendChild(el(`<h1 style="margin:0 0 8px;font-size:1.4rem">Pipeline</h1>
    <p class="muted small mb-2">Saved opportunities by capture stage.</p>`));

  const counts = Object.fromEntries(PIPELINE_STAGES.map((st) => [st, 0]));
  for (const id of s.savedIds) counts[s.stages[id] || "identified"] = (counts[s.stages[id] || "identified"] || 0) + 1;

  const stats = el(`<div class="grid-3" style="margin-bottom:16px"></div>`);
  for (const st of ["identified", "shaped", "priced", "submitted", "awarded"]) {
    stats.appendChild(el(`<div class="stat"><div class="n">${counts[st] || 0}</div><div class="l">${st}</div></div>`));
  }
  wrap.appendChild(stats);

  if (!s.savedIds.length) {
    wrap.appendChild(el(`<div class="card empty">Nothing saved yet. Open a deal and add it to the pipeline.</div>`));
    return wrap;
  }

  const list = document.createElement("div");
  list.className = "stack";
  for (const id of s.savedIds) {
    const opp = getOpp(s, id) || { noticeId: id, title: id, modelScore: 0, dealShape: "unknown" };
    const st = s.stages[id] || "identified";
    const card = el(`<button type="button" class="opp-card">
      <div class="score ${scoreClass(opp.modelScore || 0)}">${opp.modelScore ?? "—"}</div>
      <div style="flex:1;min-width:0;text-align:left">
        <h3></h3>
        <div class="chips">${shapeBadge(opp.dealShape || "unknown")}<span class="badge">${st}</span>
          ${s.analyses[id] ? '<span class="badge badge-primary">Analyzed</span>' : ""}
          ${s.packages[id] ? '<span class="badge badge-success">Bid pack</span>' : ""}
          ${s.margins[id]?.bidTarget != null ? `<span class="badge badge-accent">Target ${formatMoney(s.margins[id].bidTarget)}</span>` : ""}
        </div>
      </div>
    </button>`);
    card.querySelector("h3").textContent = opp.title;
    card.onclick = () => store.navigate("opportunity", id);
    list.appendChild(card);
  }
  wrap.appendChild(list);
  return wrap;
}

function renderBench(s) {
  const wrap = document.createElement("div");
  wrap.appendChild(el(`<h1 style="margin:0 0 8px;font-size:1.4rem">Sub &amp; vendor bench</h1>
    <p class="muted small">Partners you can put performance or supply on. Used when shaping deals.</p>`));

  const form = el(`<div class="card mt-3">
    <div class="grid-2">
      <label class="field">Name<input id="n" placeholder="Company name" /></label>
      <label class="field">Kind<select id="k"><option value="sub">Subcontractor</option><option value="vendor">Vendor</option></select></label>
      <label class="field">Trades / categories<input id="t" placeholder="flooring, painting" /></label>
      <label class="field">States<input id="st" placeholder="UT, CO" /></label>
      <label class="field">Labor rate ($/hr)<input id="lr" type="number" placeholder="55" /></label>
      <label class="field">Material markup %<input id="mm" type="number" placeholder="12" /></label>
    </div>
    <button class="btn btn-primary mt-3" id="add">Add to bench</button>
  </div>`);
  form.querySelector("#add").onclick = () => {
    const name = form.querySelector("#n").value.trim();
    if (!name) return;
    const item = {
      id: "b" + Date.now(),
      name,
      kind: form.querySelector("#k").value,
      trades: form.querySelector("#t").value.split(/,/).map((x) => x.trim()).filter(Boolean),
      states: form.querySelector("#st").value.split(/,/).map((x) => x.trim()).filter(Boolean),
      laborRate: Number(form.querySelector("#lr")?.value) || 0,
      materialMarkupPct: Number(form.querySelector("#mm")?.value) || 0,
      notes: "",
    };
    store.setBench([item, ...s.bench]);
  };
  wrap.appendChild(form);

  const list = document.createElement("div");
  list.className = "stack mt-3";
  for (const b of s.bench) {
    const row = el(`<div class="card space-between">
      <div>
        <div style="font-weight:600">${escapeHtml(b.name)}</div>
        <div class="chips mt-2"><span class="badge">${b.kind}</span>${(b.trades || []).map((t) => `<span class="badge badge-primary">${escapeHtml(t)}</span>`).join("")}</div>
        <div class="small subtle mt-2">${(b.states || []).join(", ") || "Any state"}</div>
      </div>
      <button class="btn btn-ghost" data-id="${b.id}">Remove</button>
    </div>`);
    row.querySelector("button").onclick = () => store.setBench(s.bench.filter((x) => x.id !== b.id));
    list.appendChild(row);
  }
  wrap.appendChild(list);
  return wrap;
}

function renderProfile(s) {
  const p = s.profile;
  const wrap = document.createElement("div");
  wrap.appendChild(el(`<h1 style="margin:0 0 8px;font-size:1.4rem">Company profile</h1>
    <p class="muted small mb-2">Drives model-fit scoring, margin defaults, and delivery-mode filters. Stored in this browser.</p>`));

  const form = el(`<div class="stack"></div>`);

  form.appendChild(el(`<div class="card">
    <div class="section-title" style="margin-top:0">Identity</div>
    <div class="grid-2">
      <label class="field">Company legal name<input id="companyName" value="${escapeAttr(p.companyName)}" /></label>
      <label class="field">Home state<input id="state" value="${escapeAttr(p.state || "")}" maxlength="2" /></label>
      <label class="field">Preferred states (comma-separated)<input id="preferredStates" value="${escapeAttr((p.preferredStates || []).join(", "))}" /></label>
      <label class="field">Keywords<input id="keywords" value="${escapeAttr(p.keywords || "")}" /></label>
    </div>
  </div>`));

  const modes = el(`<div class="card"><div class="section-title" style="margin-top:0">How we deliver</div><div class="check-grid" id="modes"></div></div>`);
  for (const m of DELIVERY_MODES) {
    const id = `mode-${m.id}`;
    const item = el(`<label class="check-item"><input type="checkbox" id="${id}" ${p.deliveryModes?.includes(m.id) ? "checked" : ""} /><span>${m.label}</span></label>`);
    modes.querySelector("#modes").appendChild(item);
  }
  form.appendChild(modes);

  form.appendChild(el(`<div class="card">
    <div class="section-title" style="margin-top:0">Trades we sub (comma-separated)</div>
    <input id="trades" value="${escapeAttr((p.tradeCategories || []).join(", "))}" />
    <p class="small subtle mt-2">Suggestions: ${TRADE_OPTIONS.join(", ")}</p>
    <div class="section-title">Supply we source</div>
    <input id="supply" value="${escapeAttr((p.supplyCategories || []).join(", "))}" />
    <p class="small subtle mt-2">Suggestions: ${SUPPLY_OPTIONS.join(", ")}</p>
  </div>`));

  form.appendChild(el(`<div class="card">
    <div class="section-title" style="margin-top:0">Economics</div>
    <div class="grid-2">
      <label class="field">Target labor margin %<input id="tlm" type="number" value="${p.targetLaborMarginPct ?? 18}" /></label>
      <label class="field">Target material margin %<input id="tmm" type="number" value="${p.targetMaterialMarginPct ?? 15}" /></label>
      <label class="field">Max setup capital ($)<input id="cap" type="number" value="${p.maxSetupCapital ?? 25000}" /></label>
      <label class="field">Min contract value ($)<input id="minV" type="number" value="${p.minContractValue ?? 25000}" /></label>
      <label class="field">Max contract value ($)<input id="maxV" type="number" value="${p.maxContractValue ?? 2000000}" /></label>
      <label class="field">Ideal low ($)<input id="idealL" type="number" value="${p.idealContractValueLow ?? 75000}" /></label>
      <label class="field">Ideal high ($)<input id="idealH" type="number" value="${p.idealContractValueHigh ?? 750000}" /></label>
    </div>
  </div>`));

  const certs = el(`<div class="card"><div class="section-title" style="margin-top:0">Certifications (gates set-asides)</div><div class="stack" id="certs"></div></div>`);
  for (const c of p.certifications || []) {
    certs.querySelector("#certs").appendChild(el(`<div class="row gap-2" style="align-items:center">
      <span style="min-width:120px;font-size:13px">${escapeHtml(c.type)}</span>
      <select data-cert="${escapeAttr(c.type)}">
        ${["none", "planned", "active", "expired"].map((st) => `<option value="${st}" ${c.status === st ? "selected" : ""}>${st}</option>`).join("")}
      </select>
    </div>`));
  }
  form.appendChild(certs);

  form.appendChild(el(`<div class="card">
    <div class="section-title" style="margin-top:0">Capabilities</div>
    <label class="field">Capabilities<textarea id="capab">${escapeHtml(p.capabilities || "")}</textarea></label>
    <label class="field mt-2">Past performance<textarea id="pp">${escapeHtml(p.pastPerformance || "")}</textarea></label>
  </div>`));

  const saveBtn = el(`<div class="row" style="justify-content:flex-end"><button class="btn btn-primary" id="save">Save profile</button></div>`);
  saveBtn.querySelector("#save").onclick = () => {
    const deliveryModes = DELIVERY_MODES.map((m) => m.id).filter((id) => form.querySelector(`#mode-${id}`)?.checked);
    const certifications = [...form.querySelectorAll("[data-cert]")].map((sel) => ({
      type: sel.getAttribute("data-cert"),
      status: sel.value,
    }));
    store.setProfile({
      companyName: form.querySelector("#companyName").value.trim(),
      state: form.querySelector("#state").value.trim().toUpperCase(),
      preferredStates: form.querySelector("#preferredStates").value.split(/,/).map((x) => x.trim().toUpperCase()).filter(Boolean),
      keywords: form.querySelector("#keywords").value.trim(),
      deliveryModes,
      tradeCategories: form.querySelector("#trades").value.split(/,/).map((x) => x.trim()).filter(Boolean),
      supplyCategories: form.querySelector("#supply").value.split(/,/).map((x) => x.trim()).filter(Boolean),
      targetLaborMarginPct: Number(form.querySelector("#tlm").value) || 18,
      targetMaterialMarginPct: Number(form.querySelector("#tmm").value) || 15,
      maxSetupCapital: Number(form.querySelector("#cap").value) || 0,
      minContractValue: Number(form.querySelector("#minV")?.value) || 25000,
      maxContractValue: Number(form.querySelector("#maxV")?.value) || 2000000,
      idealContractValueLow: Number(form.querySelector("#idealL")?.value) || 75000,
      idealContractValueHigh: Number(form.querySelector("#idealH")?.value) || 750000,
      capabilities: form.querySelector("#capab").value,
      pastPerformance: form.querySelector("#pp").value,
      certifications,
    });
    search({ hideHeavy: true });
    alert("Profile saved. Model scores will refresh on next search.");
  };
  form.appendChild(saveBtn);
  wrap.appendChild(form);
  return wrap;
}


function renderQuotes(opp, breakdown, s) {
  const quotes = s.quotes[opp.noticeId] || {};
  const card = el(`<div class="card">
    <div style="font-weight:600;margin-bottom:4px">Sub / vendor quotes</div>
    <p class="small muted mb-2">Quoted dollars per work line override estimates in margin roll-up.</p>
    <table class="table"><thead><tr><th>Line</th><th>Owner</th><th>Quote ($)</th><th>Bench match</th></tr></thead><tbody id="qb"></tbody></table>
    <button class="btn btn-primary mt-3" id="saveQ">Save quotes</button>
  </div>`);
  const tbody = card.querySelector("#qb");
  for (const line of breakdown) {
    const match = (s.bench || []).find((b) =>
      (line.tradeOrVendorHint || "").toLowerCase().split(/[\s,/]+/).some((tok) =>
        tok && (b.trades || []).some((tr) => tr.toLowerCase().includes(tok) || tok.includes(tr.toLowerCase())),
      ),
    );
    const tr = document.createElement("tr");
    tr.innerHTML = `<td class="small">${escapeHtml(line.description)}</td>
      <td><span class="badge">${line.owner}</span></td>
      <td><input data-id="${line.id}" type="number" value="${escapeAttr(String(quotes[line.id] ?? ""))}" placeholder="0" /></td>
      <td class="small subtle">${match ? escapeHtml(match.name) : "—"}</td>`;
    tbody.appendChild(tr);
  }
  card.querySelector("#saveQ").onclick = () => {
    const next = {};
    tbody.querySelectorAll("input").forEach((inp) => {
      if (inp.value !== "") next[inp.getAttribute("data-id")] = inp.value;
    });
    store.setQuotes(opp.noticeId, next);
    const st = store.get().stages[opp.noticeId] || "";
    if (st === "shaped" || st === "identified") store.setStage(opp.noticeId, "teamed");
    alert("Quotes saved");
  };
  return card;
}

function renderComplianceTab(opp, breakdown, s, compliance) {
  const items = buildComplianceChecklist(opp, opp.dealShape, breakdown);
  const responses = s.complianceChecks[opp.noticeId] || {};
  const score = complianceScore(items, responses);
  const wrap = el(`<div class="stack"></div>`);
  wrap.appendChild(el(
    score.blockers.length
      ? `<div class="danger-box">Required items marked No: ${score.blockers.length}. Resolve before submit.</div>`
      : score.pct === 100 && score.total
        ? `<div class="ok-box">All required checklist items marked Yes (${score.done}/${score.total}).</div>`
        : `<div class="warn-box">Compliance checklist ${score.pct}% of required items complete (${score.done}/${score.total}).</div>`,
  ));
  wrap.appendChild(el(`<div class="card"><div class="section-title" style="margin-top:0">Auto flags</div>
    <ul class="list-dot">${(compliance.notes || []).map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul></div>`));
  const list = el(`<div class="card"><div class="section-title" style="margin-top:0">Guided checklist</div><div class="stack" id="cl"></div>
    <button class="btn btn-primary mt-3" id="saveC">Save checklist</button></div>`);
  const cl = list.querySelector("#cl");
  for (const item of items) {
    cl.appendChild(el(`<div class="check-item" style="flex-direction:column;align-items:stretch;gap:8px">
      <div class="small">${item.required ? "<strong>*</strong> " : ""}${escapeHtml(item.label)} <span class="badge">${item.category}</span></div>
      <div class="row gap-2">
        <label class="small"><input type="radio" name="${item.id}" value="yes" ${responses[item.id] === "yes" ? "checked" : ""}/> Yes</label>
        <label class="small"><input type="radio" name="${item.id}" value="no" ${responses[item.id] === "no" ? "checked" : ""}/> No</label>
        <label class="small"><input type="radio" name="${item.id}" value="na" ${responses[item.id] === "na" ? "checked" : ""}/> N/A</label>
      </div>
    </div>`));
  }
  list.querySelector("#saveC").onclick = () => {
    const next = {};
    for (const item of items) {
      const sel = list.querySelector(`input[name="${item.id}"]:checked`);
      if (sel) next[item.id] = sel.value;
    }
    store.setComplianceChecks(opp.noticeId, next);
    alert("Checklist saved");
  };
  wrap.appendChild(list);

  const prop = s.proposals[opp.noticeId] || {};
  const exportCard = el(`<div class="card">
    <div class="section-title" style="margin-top:0">Export for human review</div>
    <p class="small muted">Download the compliance matrix, proposal outline, and review checklist. BidForge never submits to the Government.</p>
    <div class="row gap-2 mt-3">
      <button class="btn btn-secondary" id="exMd">Markdown</button>
      <button class="btn btn-secondary" id="exHtml">HTML for Word</button>
    </div>
  </div>`);
  const payload = () => ({
    opp,
    matrix: prop.matrix || [],
    storyboard: prop.storyboard || {},
    critique: prop.critique || {},
    volumes: prop.volumes || {},
    complianceItems: items,
    complianceResponses: store.get().complianceChecks[opp.noticeId] || {},
  });
  exportCard.querySelector("#exMd").onclick = () =>
    downloadText(`review-package-${opp.noticeId}.md`, exportComplianceAndOutlineMarkdown(payload()));
  exportCard.querySelector("#exHtml").onclick = () =>
    downloadText(
      `review-package-${opp.noticeId}.html`,
      exportComplianceAndOutlineHtml(payload()),
      "text/html;charset=utf-8",
    );
  wrap.appendChild(exportCard);
  return wrap;
}

function renderAdmin(opp, s) {
  let admin = s.admin[opp.noticeId] || emptyAdmin(s.margins[opp.noticeId]?.bidTarget || 0);
  const pl = computePL(admin);
  const wrap = el(`<div class="stack"></div>`);
  wrap.appendChild(el(`<div class="warn-box">Post-award workspace. Set stage to awarded/admin to track P&amp;L.</div>`));
  wrap.appendChild(el(`<div class="margin-grid">
    <div class="margin-out"><div class="k">Contract value</div><div class="v">${formatMoney(pl.contractValue)}</div></div>
    <div class="margin-out"><div class="k">Invoiced</div><div class="v">${formatMoney(pl.revenue)}</div></div>
    <div class="margin-out"><div class="k">Costs</div><div class="v">${formatMoney(pl.cost)}</div></div>
    <div class="margin-out"><div class="k">Spread</div><div class="v">${formatMoney(pl.spread)}</div></div>
  </div>`));
  const form = el(`<div class="card">
    <div class="section-title" style="margin-top:0">Contract setup</div>
    <div class="grid-2">
      <label class="field">Contract value ($)<input id="cv" type="number" value="${admin.contractValue || ""}" /></label>
      <label class="field">Next deliverable<input id="nd" value="${escapeAttr(admin.nextDeliverable || "")}" /></label>
      <label class="field">COR contact<input id="cor" value="${escapeAttr(admin.corContact || "")}" /></label>
      <label class="field">Notes<input id="notes" value="${escapeAttr(admin.notes || "")}" /></label>
    </div>
    <div class="row gap-2 mt-3">
      <label class="small"><input type="checkbox" id="ko" ${admin.kickoffDone ? "checked" : ""}/> Kickoff done</label>
      <label class="small"><input type="checkbox" id="pos" ${admin.subPosIssued ? "checked" : ""}/> Sub POs issued</label>
      <label class="small"><input type="checkbox" id="inv" ${admin.firstInvoiceSent ? "checked" : ""}/> First invoice sent</label>
    </div>
    <button class="btn btn-primary mt-3" id="saveA">Save admin</button>
  </div>`);
  form.querySelector("#saveA").onclick = () => {
    store.setAdmin(opp.noticeId, {
      contractValue: form.querySelector("#cv").value,
      nextDeliverable: form.querySelector("#nd").value,
      corContact: form.querySelector("#cor").value,
      notes: form.querySelector("#notes").value,
      kickoffDone: form.querySelector("#ko").checked,
      subPosIssued: form.querySelector("#pos").checked,
      firstInvoiceSent: form.querySelector("#inv").checked,
      costs: admin.costs || [],
      invoices: admin.invoices || [],
    });
    const st = store.get().stages[opp.noticeId];
    if (!["awarded", "admin"].includes(st)) store.setStage(opp.noticeId, "admin");
    alert("Admin saved");
  };
  wrap.appendChild(form);
  const costCard = el(`<div class="card">
    <div class="section-title" style="margin-top:0">Add cost</div>
    <div class="grid-2">
      <label class="field">Description<input id="cd" /></label>
      <label class="field">Amount ($)<input id="ca" type="number" /></label>
    </div>
    <button class="btn btn-secondary mt-2" id="addC">Add cost</button>
    <ul class="list-dot mt-3">${(admin.costs || []).map((c) => `<li>${escapeHtml(c.date)} · ${escapeHtml(c.description)} · ${formatMoney(c.amount)}</li>`).join("") || "<li class='subtle'>No costs</li>"}</ul>
  </div>`);
  costCard.querySelector("#addC").onclick = () => {
    const cur = store.get().admin[opp.noticeId] || admin;
    store.setAdmin(opp.noticeId, addCostLine(cur, { description: costCard.querySelector("#cd").value || "Cost", amount: costCard.querySelector("#ca").value }));
    render();
  };
  const invCard = el(`<div class="card">
    <div class="section-title" style="margin-top:0">Add invoice</div>
    <div class="grid-2">
      <label class="field">Description<input id="id" /></label>
      <label class="field">Amount ($)<input id="ia" type="number" /></label>
    </div>
    <button class="btn btn-secondary mt-2" id="addI">Add invoice</button>
    <ul class="list-dot mt-3">${(admin.invoices || []).map((c) => `<li>${escapeHtml(c.date)} · ${escapeHtml(c.description)} · ${formatMoney(c.amount)}</li>`).join("") || "<li class='subtle'>No invoices</li>"}</ul>
  </div>`);
  invCard.querySelector("#addI").onclick = () => {
    const cur = store.get().admin[opp.noticeId] || admin;
    store.setAdmin(opp.noticeId, addInvoiceLine(cur, { description: invCard.querySelector("#id").value || "Invoice", amount: invCard.querySelector("#ia").value }));
    render();
  };
  wrap.appendChild(costCard);
  wrap.appendChild(invCard);
  return wrap;
}


function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, "&#39;");
}
function downloadText(filename, content, type = "text/markdown;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

render();
