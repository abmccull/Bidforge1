/**
 * Capture overlay: saved NAICS/PSC filters + flooring scope checklist.
 * Loaded from index.html so federal Find-deals markup in main.js stays unchanged.
 */
import {
  FILTER_PRESETS,
  FLOORING_NAICS,
  FLOORING_PSC,
  opportunityMatchesCodes,
  isFlooringOpportunity,
} from "./flooring-codes.js";
import {
  loadSavedFilters,
  saveSavedFilters,
  clearSavedFilters,
  filtersAreActive,
} from "./saved-filters.js";
import {
  flooringScopeItemsFor,
  loadFlooringScopeChecks,
  saveFlooringScopeChecks,
} from "./flooring-scope.js";
import { DEMO_OPPORTUNITIES } from "./data.js";

const PANEL_ID = "bf-capture-filters";
const SCOPE_ID = "bf-flooring-scope";

function currentFilters() {
  return loadSavedFilters();
}

function insertAfter(node, newNode) {
  const parent = node?.parentNode;
  if (!parent) return false;
  if (node.nextSibling) parent.insertBefore(newNode, node.nextSibling);
  else parent.appendChild(newNode);
  return true;
}

function patchSamSearchUrl(rawUrl) {
  try {
    const url = new URL(rawUrl, window.location.origin);
    if (!url.pathname.endsWith("/api/sam/search")) return rawUrl;
    const filters = currentFilters();
    if (filters.ncode && !url.searchParams.get("ncode")) url.searchParams.set("ncode", filters.ncode);
    if (filters.ccode && !url.searchParams.get("ccode")) url.searchParams.set("ccode", filters.ccode);
    return url.pathname + url.search;
  } catch {
    return rawUrl;
  }
}

function installFetchPatch() {
  if (window.__bidforgeCaptureFetchPatched) return;
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === "string") return original(patchSamSearchUrl(input), init);
    if (input instanceof Request) {
      const next = patchSamSearchUrl(input.url);
      if (next !== input.url) return original(new Request(next, input), init);
    }
    return original(input, init);
  };
  window.__bidforgeCaptureFetchPatched = true;
}

function optionList(rows, selected) {
  return rows
    .map((row) => {
      const sel = row.code === selected ? " selected" : "";
      return `<option value="${row.code}"${sel}>${row.code} — ${row.title}</option>`;
    })
    .join("");
}

function renderFilterPanel(host) {
  if (!host || host.querySelector(`#${PANEL_ID}`)) return;
  const filters = currentFilters();
  const panel = document.createElement("div");
  panel.id = PANEL_ID;
  panel.className = "card capture-filters";
  panel.innerHTML = `
    <div class="section-title" style="margin-top:0">Saved NAICS / PSC filters</div>
    <p class="small muted">These persist in this browser and are sent to the SAM.gov proxy as <span class="mono">ncode</span> and <span class="mono">ccode</span>. Demo results are filtered locally.</p>
    <div class="toolbar">
      <label class="field">Preset
        <select id="bfPreset">
          <option value="">Custom / none</option>
          ${FILTER_PRESETS.map((p) => `<option value="${p.id}"${p.id === filters.presetId ? " selected" : ""}>${p.label}</option>`).join("")}
        </select>
      </label>
      <label class="field">NAICS
        <select id="bfNaics">
          <option value="">Any NAICS</option>
          ${optionList(FLOORING_NAICS, filters.ncode)}
        </select>
      </label>
      <label class="field">PSC
        <select id="bfPsc">
          <option value="">Any PSC</option>
          ${optionList(FLOORING_PSC, filters.ccode)}
        </select>
      </label>
      <label class="field">NAICS (typed)
        <input id="bfNaicsTyped" maxlength="6" placeholder="238330" value="${filters.ncode}" />
      </label>
      <label class="field">PSC (typed)
        <input id="bfPscTyped" maxlength="8" placeholder="Z2JZ" value="${filters.ccode}" />
      </label>
      <button type="button" class="btn btn-primary" id="bfSaveFilters">Save &amp; apply</button>
      <button type="button" class="btn btn-secondary" id="bfClearFilters">Clear</button>
    </div>
    <p class="small subtle" id="bfFilterStatus"></p>
  `;

  const presetEl = panel.querySelector("#bfPreset");
  const naicsEl = panel.querySelector("#bfNaics");
  const pscEl = panel.querySelector("#bfPsc");
  const naicsTyped = panel.querySelector("#bfNaicsTyped");
  const pscTyped = panel.querySelector("#bfPscTyped");
  const status = panel.querySelector("#bfFilterStatus");

  const syncStatus = (f) => {
    status.textContent = filtersAreActive(f)
      ? `Active filters: NAICS ${f.ncode || "any"} · PSC ${f.ccode || "any"}`
      : "No NAICS/PSC filter saved.";
  };
  syncStatus(filters);

  presetEl.onchange = () => {
    const preset = FILTER_PRESETS.find((p) => p.id === presetEl.value);
    if (!preset) return;
    naicsEl.value = preset.ncode;
    pscEl.value = preset.ccode;
    naicsTyped.value = preset.ncode;
    pscTyped.value = preset.ccode;
    const kw = document.querySelector("#kw");
    const state = document.querySelector("#state");
    if (kw && preset.keywords) kw.value = preset.keywords;
    if (state && preset.state) state.value = preset.state;
  };
  naicsEl.onchange = () => {
    naicsTyped.value = naicsEl.value;
  };
  pscEl.onchange = () => {
    pscTyped.value = pscEl.value;
  };

  panel.querySelector("#bfSaveFilters").onclick = () => {
    const next = saveSavedFilters({
      ncode: naicsTyped.value || naicsEl.value,
      ccode: pscTyped.value || pscEl.value,
      presetId: presetEl.value,
    });
    syncStatus(next);
    const searchBtn = document.querySelector("#searchBtn");
    if (searchBtn) searchBtn.click();
    else applyDemoCardFilter();
  };
  panel.querySelector("#bfClearFilters").onclick = () => {
    const next = clearSavedFilters();
    naicsEl.value = "";
    pscEl.value = "";
    naicsTyped.value = "";
    pscTyped.value = "";
    presetEl.value = "";
    syncStatus(next);
    const searchBtn = document.querySelector("#searchBtn");
    if (searchBtn) searchBtn.click();
    else applyDemoCardFilter();
  };

  const searchCard = host.querySelector(".card");
  if (!insertAfter(searchCard, panel)) host.appendChild(panel);
}

function demoByTitle(title) {
  return DEMO_OPPORTUNITIES.find((o) => o.title === title) || null;
}

function applyDemoCardFilter() {
  const filters = currentFilters();
  const cards = document.querySelectorAll("button.opp-card");
  let hidden = 0;
  let sawDemo = false;
  for (const card of cards) {
    const title = card.querySelector("h3")?.textContent || "";
    const demo = demoByTitle(title);
    // Live SAM cards are already filtered by the proxy. Only demo titles are filtered locally.
    if (!demo) {
      card.style.display = "";
      continue;
    }
    sawDemo = true;
    const ok = opportunityMatchesCodes(demo, filters);
    card.style.display = ok ? "" : "none";
    if (!ok) hidden += 1;
    if (ok && demo.classificationCode && !card.querySelector("[data-psc-badge]")) {
      const chipsEl = card.querySelector(".chips");
      if (chipsEl) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.dataset.pscBadge = "1";
        badge.textContent = `PSC ${demo.classificationCode}`;
        chipsEl.appendChild(badge);
      }
    }
  }
  const status = document.querySelector("#bfFilterStatus");
  if (!status) return;
  const base = filtersAreActive(filters)
    ? `Active filters: NAICS ${filters.ncode || "any"} · PSC ${filters.ccode || "any"}`
    : "No NAICS/PSC filter saved.";
  status.textContent =
    sawDemo && filtersAreActive(filters) && hidden
      ? `${base} · ${hidden} card(s) hidden by NAICS/PSC`
      : base;
}

function noticeIdFromPage() {
  const hash = window.location.hash || "";
  const fromHash = hash.match(/notice[=/]([A-Za-z0-9._-]+)/);
  if (fromHash) return fromHash[1];
  const heading = document.querySelector("main h1, main h2");
  const title = heading?.textContent?.trim();
  const demo = title ? demoByTitle(title) : null;
  if (demo) return demo.noticeId;
  const back = document.querySelector("#back");
  if (!back) return "";
  const stored = sessionStorage.getItem("bidforge-last-notice") || "";
  return stored;
}

function currentOpportunityGuess() {
  const heading = document.querySelector("main h1, main h2, main h3");
  const title = heading?.textContent?.trim() || "";
  const demo = demoByTitle(title);
  if (demo) return demo;
  const bodyText = document.querySelector("main")?.innerText || "";
  const naics = (bodyText.match(/NAICS\s+(\d{6})/) || [])[1] || "";
  return {
    noticeId: noticeIdFromPage() || title.slice(0, 40),
    title,
    descriptionText: bodyText.slice(0, 4000),
    naicsCode: naics,
    state: (bodyText.match(/\b(UT|CO|AZ|CA|TX|WI)\b/) || [])[1] || "",
  };
}

function renderScopePanel(main) {
  if (!main || main.querySelector(`#${SCOPE_ID}`)) return;
  if (!document.querySelector("#back")) return;
  const opp = currentOpportunityGuess();
  if (!isFlooringOpportunity(opp)) return;
  const items = flooringScopeItemsFor(opp);
  if (!items.length) return;
  const noticeId = opp.noticeId || opp.title;
  const saved = loadFlooringScopeChecks(noticeId);
  const card = document.createElement("div");
  card.id = SCOPE_ID;
  card.className = "card flooring-scope";
  card.innerHTML = `
    <div class="section-title" style="margin-top:0">Flooring scope checklist</div>
    <p class="small muted">Capture prompts for flooring installs. Confirm every item against the solicitation. BidForge does not submit bids.</p>
    <div class="stack" id="bfScopeItems"></div>
    <button type="button" class="btn btn-secondary mt-3" id="bfSaveScope">Save flooring checklist</button>
  `;
  const list = card.querySelector("#bfScopeItems");
  for (const item of items) {
    const row = document.createElement("label");
    row.className = "check-item";
    row.innerHTML = `<input type="checkbox" data-scope-id="${item.id}" ${saved[item.id] ? "checked" : ""} />
      <span>${item.required ? "<strong>*</strong> " : ""}${item.label}</span>`;
    list.appendChild(row);
  }
  card.querySelector("#bfSaveScope").onclick = () => {
    const next = {};
    for (const input of card.querySelectorAll("input[data-scope-id]")) {
      next[input.dataset.scopeId] = input.checked;
    }
    saveFlooringScopeChecks(noticeId, next);
  };
  const tabs = main.querySelector(".tabs");
  if (!insertAfter(tabs, card)) main.appendChild(card);
}

let enhanceQueued = false;

function dropDuplicateMains() {
  // main.js setBreakdown() during the first opportunity render re-enters render()
  // and can leave a second <main>. Keep the first (complete) tree. main.js is owned
  // by open PR #2, so this overlay cleans the duplicate without editing that file.
  const mains = document.querySelectorAll("#root > main");
  for (let i = 1; i < mains.length; i += 1) mains[i].remove();
}

function enhance() {
  dropDuplicateMains();
  const main = document.querySelector("main");
  if (!main) return;
  const searchBtn = document.querySelector("#searchBtn");
  if (searchBtn) {
    renderFilterPanel(main);
    applyDemoCardFilter();
  }
  renderScopePanel(main);
}

function queueEnhance() {
  if (enhanceQueued) return;
  enhanceQueued = true;
  requestAnimationFrame(() => {
    enhanceQueued = false;
    enhance();
  });
}

function start() {
  installFetchPatch();
  const root = document.getElementById("root");
  if (!root) return;
  const observer = new MutationObserver(() => {
    queueEnhance();
  });
  observer.observe(root, { childList: true, subtree: true });
  enhance();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start);
} else {
  start();
}

export { patchSamSearchUrl, applyDemoCardFilter };
