/** Commercial Bid Desk UI. Review-only drafts; never submits bids or sends RFIs. */

import { DEMO_PACKAGE } from "./demo.js";
import { runCommercialBidDesk } from "./engine.js";
import { PLANK_AND_GO_PROFILE } from "./profile.js";
import { createCommercialStore } from "./store.js";

export function createCommercialUI({ el, escapeHtml, downloadText, getLibrary, onChange }) {
  const store = createCommercialStore(() => {
    if (typeof onChange === "function") onChange();
  });

  function render(federalStore) {
    const wrap = document.createElement("div");
    const s = store.get();
    const job = store.getActiveJob();

    wrap.appendChild(
      el(`<section class="hero">
        <span class="badge badge-primary">Commercial Bid Desk</span>
        <h1>Plank &amp; Go LLC — GC bid desk</h1>
        <p>Paste or upload a private commercial bid invitation and CSI Division 09 spec book. BidForge shreds the package, builds a scope checklist and compliance matrix, drafts RFIs, and writes a scope letter with price placeholders for Alec to review. Nothing is submitted to a GC from this app.</p>
      </section>`),
    );

    wrap.appendChild(renderInput(job, federalStore));

    if (!job?.result?.ok) {
      wrap.appendChild(
        el(`<div class="card empty">Load the demo package or paste invitation/spec text, then run the bid desk.</div>`),
      );
      return wrap;
    }

    wrap.appendChild(renderTabs(s.tab));
    wrap.appendChild(renderResult(job.result, s.tab));
    wrap.appendChild(
      el(`<p class="small subtle mt-4">Disclaimer: Drafts are internal. Alec reviews, prices, signs, and sends any GC correspondence outside BidForge. This mode never submits bids.</p>`),
    );
    return wrap;
  }

  function renderInput(job, federalStore) {
    const card = el(`<div class="card">
      <div class="section-title" style="margin-top:0">Invitation and spec book</div>
      <div class="grid-2">
        <label class="field">Bid invitation
          <textarea id="inv" style="min-height:180px" placeholder="Paste GC invitation to bid…"></textarea>
        </label>
        <label class="field">Division 09 spec book
          <textarea id="spec" style="min-height:180px" placeholder="Paste CSI spec sections…"></textarea>
        </label>
      </div>
      <div class="row gap-2 mt-3">
        <label class="field" style="min-width:220px">Upload invitation (.txt)
          <input id="upInv" type="file" accept=".txt,.md,.text,text/plain" />
        </label>
        <label class="field" style="min-width:220px">Upload spec book (.txt)
          <input id="upSpec" type="file" accept=".txt,.md,.text,text/plain" />
        </label>
      </div>
      <div class="row gap-2 mt-3">
        <button class="btn btn-secondary" id="demo">Load demo package</button>
        <button class="btn btn-primary" id="run">Run bid desk</button>
      </div>
      <p class="small muted mt-2">Company: ${escapeHtml(PLANK_AND_GO_PROFILE.companyName)} · Reviewer: ${escapeHtml(PLANK_AND_GO_PROFILE.reviewerName)} · Utah commercial flooring</p>
    </div>`);

    const inv = card.querySelector("#inv");
    const spec = card.querySelector("#spec");
    if (job?.invitationText) inv.value = job.invitationText;
    if (job?.specText) spec.value = job.specText;

    card.querySelector("#demo").onclick = () => {
      inv.value = DEMO_PACKAGE.invitationText;
      spec.value = DEMO_PACKAGE.specText;
    };
    card.querySelector("#upInv").onchange = (e) => readFileInto(e, inv);
    card.querySelector("#upSpec").onchange = (e) => readFileInto(e, spec);
    card.querySelector("#run").onclick = () => {
      let result;
      try {
        result = runCommercialBidDesk({
          invitationText: inv.value,
          specText: spec.value,
          library: getLibrary ? getLibrary() : federalStore?.get?.().library,
          profile: PLANK_AND_GO_PROFILE,
        });
      } catch (err) {
        alert(err?.message || "Bid desk could not draft this package.");
        return;
      }
      if (!result.ok) {
        alert(result.error);
        return;
      }
      store.upsertJob({
        id: job?.id || DEMO_PACKAGE.id,
        title: result.meta.projectName || "Commercial flooring bid",
        invitationText: inv.value,
        specText: spec.value,
        result,
      });
      store.setTab("checklist");
    };
    return card;
  }

  function renderTabs(active) {
    const tabs = el(`<div class="tabs"></div>`);
    const defs = [
      ["checklist", "Scope checklist"],
      ["rfis", "RFIs to GC"],
      ["draft", "Draft letter"],
      ["matrix", "Compliance matrix"],
    ];
    for (const [id, label] of defs) {
      const b = document.createElement("button");
      b.textContent = label;
      if (active === id) b.classList.add("active");
      b.onclick = () => store.setTab(id);
      tabs.appendChild(b);
    }
    return tabs;
  }

  function renderResult(result, tab) {
    const wrap = el(`<div class="stack"></div>`);
    const c = result.critique || {};
    wrap.appendChild(
      el(`<div class="${c.canExport ? "ok-box" : "warn-box"}">
        <strong>Review readiness: ${c.readyScore ?? "—"}/100</strong>
        — Alec still prices, edits, and sends. BidForge does not submit.
        <ul class="list-dot mt-2">${(c.warnings || []).map((w) => `<li>${escapeHtml(w)}</li>`).join("") || "<li>No warnings</li>"}</ul>
      </div>`),
    );

    if (tab === "checklist" || tab === "input") wrap.appendChild(renderChecklist(result));
    if (tab === "rfis") wrap.appendChild(renderRfis(result));
    if (tab === "draft") wrap.appendChild(renderDraft(result));
    if (tab === "matrix") wrap.appendChild(renderMatrix(result));
    return wrap;
  }

  function renderChecklist(result) {
    const card = el(`<div class="card">
      <div class="space-between mb-2">
        <div class="section-title" style="margin:0">Scope checklist</div>
        <button class="btn btn-secondary" id="dlCheck">Download checklist</button>
      </div>
      <div style="overflow-x:auto">
        <table class="table"><thead><tr><th>Item</th><th>Status</th><th>Detail</th></tr></thead>
        <tbody>${(result.checklist.items || [])
          .map(
            (i) => `<tr>
            <td>${escapeHtml(i.label)}</td>
            <td><span class="badge ${badgeFor(i.status)}">${escapeHtml(i.status)}</span></td>
            <td class="small">${escapeHtml(i.detail)}</td>
          </tr>`,
          )
          .join("")}</tbody></table>
      </div>
    </div>`);
    card.querySelector("#dlCheck").onclick = () =>
      downloadText("scope-checklist.md", checklistMarkdown(result));
    return card;
  }

  function renderRfis(result) {
    const card = el(`<div class="card">
      <div class="space-between mb-2">
        <div>
          <div class="section-title" style="margin:0">Draft RFIs / questions</div>
          <p class="small muted" style="margin:4px 0 0">${escapeHtml(result.rfis.disclaimer)}</p>
        </div>
        <button class="btn btn-secondary" id="dlRfi">Download RFIs</button>
      </div>
      <ol class="list-dot">${(result.rfis.items || [])
        .map((r) => `<li><strong>${escapeHtml(r.id)}</strong> ${escapeHtml(r.question)} <span class="subtle">(${escapeHtml(r.reason)})</span></li>`)
        .join("")}</ol>
    </div>`);
    card.querySelector("#dlRfi").onclick = () => downloadText("gc-rfis.md", result.rfiMarkdown);
    return card;
  }

  function renderDraft(result) {
    const card = el(`<div class="card">
      <div class="space-between mb-2">
        <div class="section-title" style="margin:0">Draft proposal / scope letter</div>
        <button class="btn btn-secondary" id="dlDraft">Download draft</button>
      </div>
      <pre class="pre" style="max-height:480px;overflow:auto">${escapeHtml(result.draft.fullMarkdown)}</pre>
    </div>`);
    card.querySelector("#dlDraft").onclick = () =>
      downloadText("scope-letter-draft.md", result.draft.fullMarkdown);
    return card;
  }

  function renderMatrix(result) {
    const matrix = result.matrix || [];
    const addressed = matrix.filter((r) => r.status === "addressed").length;
    return el(`<div class="card">
      <div class="section-title" style="margin-top:0">Compliance matrix (${addressed}/${matrix.length} addressed)</div>
      <div style="overflow-x:auto;max-height:360px;overflow-y:auto">
        <table class="table"><thead><tr><th>ID</th><th>Ref</th><th>Requirement</th><th>Section</th><th>Status</th></tr></thead>
        <tbody>${matrix
          .slice(0, 80)
          .map(
            (r) => `<tr>
            <td class="mono">${escapeHtml(r.id)}</td>
            <td class="small">${escapeHtml(r.ref)}</td>
            <td class="small">${escapeHtml(String(r.text || "").slice(0, 160))}</td>
            <td class="small">${escapeHtml(r.proposalSection || "")}</td>
            <td><span class="badge ${r.status === "addressed" ? "badge-success" : "badge-warning"}">${escapeHtml(r.status)}</span></td>
          </tr>`,
          )
          .join("")}</tbody></table>
      </div>
    </div>`);
  }

  return { render, store };
}

function badgeFor(status) {
  if (status === "found") return "badge-success";
  if (status === "verify") return "badge-warning";
  return "badge-danger";
}

function checklistMarkdown(result) {
  const lines = [`# Scope checklist — ${result.meta.projectName || "Commercial bid"}`, ""];
  for (const i of result.checklist.items || []) {
    lines.push(`- **${i.label}** [${i.status}]: ${i.detail}`);
  }
  return lines.join("\n");
}

function readFileInto(event, textarea) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    textarea.value = String(reader.result || "");
  };
  reader.readAsText(file);
}
