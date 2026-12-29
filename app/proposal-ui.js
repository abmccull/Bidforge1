/** UI for evidence library and AI proposal workspace. */
import { emptyPastPerf, sampleLibrary } from "./library.js";
import { runFullProposalPipeline, synthesizeRfpText } from "./proposal-engine.js";
import {
  exportComplianceAndOutlineMarkdown,
  exportComplianceAndOutlineHtml,
} from "./export.js";
import { buildComplianceChecklist } from "./compliance.js";

export function createProposalUI({ el, escapeHtml, escapeAttr, downloadText, store, formatMoney }) {
  function renderLibrary(s) {
    const lib = s.library || sampleLibrary();
    const wrap = document.createElement("div");
    wrap.appendChild(
      el(`<h1 style="margin:0 0 8px;font-size:1.4rem">Evidence library</h1>
      <p class="muted small mb-2">Past performance and capabilities. Proposal drafts may only cite these IDs.</p>`),
    );

    const add = el(`<div class="card">
      <div class="section-title" style="margin-top:0">Add past performance</div>
      <div class="grid-2">
        <label class="field">Title<input id="t" /></label>
        <label class="field">Contract #<input id="cn" /></label>
        <label class="field">Customer<input id="cu" /></label>
        <label class="field">NAICS<input id="na" /></label>
        <label class="field">Value ($)<input id="va" type="number" /></label>
        <label class="field">Tags (comma)<input id="tg" placeholder="flooring, UT" /></label>
      </div>
      <label class="field mt-2">Scope<textarea id="sc"></textarea></label>
      <label class="field mt-2">Outcomes<textarea id="oc"></textarea></label>
      <button class="btn btn-primary mt-3" id="addPP">Add record</button>
      <button class="btn btn-secondary mt-3" id="resetLib">Reset sample library</button>
    </div>`);

    add.querySelector("#addPP").onclick = () => {
      const pp = emptyPastPerf();
      pp.title = add.querySelector("#t").value.trim() || "Untitled";
      pp.contractNumber = add.querySelector("#cn").value.trim();
      pp.customer = add.querySelector("#cu").value.trim();
      pp.naics = add.querySelector("#na").value.trim();
      pp.value = add.querySelector("#va").value;
      pp.scope = add.querySelector("#sc").value;
      pp.outcomes = add.querySelector("#oc").value;
      pp.tags = add.querySelector("#tg").value.split(/,/).map((x) => x.trim()).filter(Boolean);
      store.setLibrary({ ...lib, pastPerformance: [pp, ...(lib.pastPerformance || [])] });
    };
    add.querySelector("#resetLib").onclick = () => {
      if (confirm("Replace library with sample records?")) store.setLibrary(sampleLibrary());
    };
    wrap.appendChild(add);

    const list = document.createElement("div");
    list.className = "stack mt-3";
    for (const pp of lib.pastPerformance || []) {
      const row = el(`<div class="card space-between">
        <div>
          <div style="font-weight:600"><span class="badge badge-primary">${escapeHtml(pp.id)}</span> ${escapeHtml(pp.title)}</div>
          <div class="small muted mt-2">${escapeHtml(pp.contractNumber || "—")} · ${escapeHtml(pp.customer || pp.agency || "—")} · ${escapeHtml(String(pp.value || "—"))}</div>
          <div class="small subtle mt-2">${escapeHtml((pp.scope || "").slice(0, 180))}</div>
          <div class="chips mt-2">${(pp.tags || []).map((tg) => `<span class="badge">${escapeHtml(tg)}</span>`).join("")}</div>
        </div>
        <button class="btn btn-ghost" data-id="${escapeAttr(pp.id)}">Remove</button>
      </div>`);
      row.querySelector("button").onclick = () => {
        store.setLibrary({
          ...lib,
          pastPerformance: (lib.pastPerformance || []).filter((x) => x.id !== pp.id),
        });
      };
      list.appendChild(row);
    }
    wrap.appendChild(list);

    wrap.appendChild(
      el(`<div class="card mt-3"><div class="section-title" style="margin-top:0">Capabilities</div>
      <ul class="list-dot">${(lib.capabilities || []).map((c) => `<li><span class="badge">${escapeHtml(c.id)}</span> ${escapeHtml(c.text)}</li>`).join("")}</ul>
    </div>`),
    );
    return wrap;
  }

  function renderProposalWorkspace(opp, s) {
    const prop = s.proposals[opp.noticeId] || null;
    const solText = s.solicitationTexts[opp.noticeId] || "";
    const wrap = el(`<div class="stack"></div>`);

    wrap.appendChild(
      el(`<div class="card">
      <div style="font-weight:600">AI Proposal Engine</div>
      <p class="small muted mt-2"><strong>Your role:</strong> select pursue from AI grades, then review/edit this draft and sign/send. AI shreds, scores coverage, and drafts from Library evidence only.</p>
      <label class="field mt-3">Solicitation text (paste full RFP). Blank uses synthesized L/M/C structure from the notice.
        <textarea id="sol" style="min-height:140px">${escapeHtml(solText)}</textarea>
      </label>
      <div class="row gap-2 mt-3">
        <button class="btn btn-primary" id="run">Run full pipeline</button>
        <button class="btn btn-secondary" id="syn">Load synthesized RFP template</button>
        ${prop?.volumes ? `<button class="btn btn-secondary" id="dl">Download full draft</button>` : ""}
        ${prop?.matrix ? `<button class="btn btn-secondary" id="dlMd">Export matrix + outline (Markdown)</button>` : ""}
        ${prop?.matrix ? `<button class="btn btn-secondary" id="dlHtml">Export matrix + outline (HTML for Word)</button>` : ""}
      </div>
    </div>`),
    );

    wrap.querySelector("#syn").onclick = () => {
      const text = synthesizeRfpText(opp);
      wrap.querySelector("#sol").value = text;
      store.setSolicitationText(opp.noticeId, text);
    };
    wrap.querySelector("#run").onclick = () => {
      const text = wrap.querySelector("#sol").value;
      store.setSolicitationText(opp.noticeId, text);
      const result = runFullProposalPipeline({
        opp,
        profile: s.profile,
        library: s.library,
        breakdown: s.breakdowns[opp.noticeId],
        margin: s.margins[opp.noticeId],
        quotes: s.quotes[opp.noticeId],
        solicitationText: text,
      });
      store.setProposal(opp.noticeId, result);
      store.setStage(opp.noticeId, "drafting");
      alert(`AI draft ready (score ${result.critique.readyScore}/100). Move to Review when you start editing, then submit yourself.`);
    };
    const dl = wrap.querySelector("#dl");
    if (dl) dl.onclick = () => downloadText(`proposal-${opp.noticeId}.md`, prop.volumes.fullMarkdown);
    const exportPayload = () => ({
      opp,
      matrix: prop.matrix,
      storyboard: prop.storyboard,
      critique: prop.critique,
      volumes: prop.volumes,
      complianceItems: buildComplianceChecklist(opp, opp.dealShape, s.breakdowns[opp.noticeId]),
      complianceResponses: s.complianceChecks?.[opp.noticeId] || {},
    });
    const dlMd = wrap.querySelector("#dlMd");
    if (dlMd) {
      dlMd.onclick = () =>
        downloadText(
          `review-package-${opp.noticeId}.md`,
          exportComplianceAndOutlineMarkdown(exportPayload()),
        );
    }
    const dlHtml = wrap.querySelector("#dlHtml");
    if (dlHtml) {
      dlHtml.onclick = () =>
        downloadText(
          `review-package-${opp.noticeId}.html`,
          exportComplianceAndOutlineHtml(exportPayload()),
          "text/html;charset=utf-8",
        );
    }

    if (!prop) {
      wrap.appendChild(el(`<div class="card empty">No proposal run yet. Load template or paste RFP text, then run pipeline.</div>`));
      return wrap;
    }

    const c = prop.critique || {};
    wrap.appendChild(
      el(`<div class="${c.canExport ? "ok-box" : "danger-box"}">
      <strong>Submit readiness: ${c.readyScore}/100</strong>
      ${c.canExport ? " — Automated checks clear. You still review, edit, sign, and send." : " — Fix blockers (or accept risk) before you treat this as send-ready."}
      <ul class="list-dot mt-2">${(c.blockers || []).map((b) => `<li>${escapeHtml(b)}</li>`).join("") || "<li>No blockers</li>"}</ul>
      ${(c.warnings || []).length ? `<div class="small mt-2">Warnings: ${c.warnings.map(escapeHtml).join("; ")}</div>` : ""}
      ${(c.strengths || []).length ? `<div class="small mt-2">Strengths: ${c.strengths.map(escapeHtml).join("; ")}</div>` : ""}
      <div class="row gap-2 mt-3">
        <button class="btn btn-secondary" id="markReview">I'm reviewing / editing</button>
        <button class="btn btn-primary" id="markSubmitted">Mark submitted (human sent)</button>
      </div>
    </div>`),
    );
    wrap.querySelector("#markReview").onclick = () => {
      store.setStage(opp.noticeId, "review");
      alert("Stage → review. Edit the downloaded draft offline or in your doc tool, then mark submitted when sent.");
    };
    wrap.querySelector("#markSubmitted").onclick = () => {
      store.setStage(opp.noticeId, "submitted");
      alert("Stage → submitted. Record the final package in your files; update admin if awarded.");
    };

    const matrix = prop.matrix || [];
    const addressed = matrix.filter((r) => r.status === "addressed").length;
    wrap.appendChild(
      el(`<div class="card">
      <div class="section-title" style="margin-top:0">Compliance matrix (${addressed}/${matrix.length} addressed)</div>
      <div style="overflow-x:auto;max-height:280px;overflow-y:auto">
        <table class="table"><thead><tr><th>ID</th><th>Ref</th><th>Requirement</th><th>Section</th><th>Status</th></tr></thead>
        <tbody>${matrix
          .slice(0, 50)
          .map(
            (r) => `<tr>
          <td class="mono">${escapeHtml(r.id)}</td>
          <td class="small">${escapeHtml(r.ref)}</td>
          <td class="small">${escapeHtml(r.text.slice(0, 140))}</td>
          <td class="small">${escapeHtml(r.proposalSection || "")}</td>
          <td><span class="badge ${r.status === "addressed" ? "badge-success" : "badge-warning"}">${escapeHtml(r.status)}</span></td>
        </tr>`,
          )
          .join("")}</tbody></table>
      </div>
    </div>`),
    );

    const themes = prop.storyboard?.themes || [];
    wrap.appendChild(
      el(`<div class="card">
      <div class="section-title" style="margin-top:0">Storyboard</div>
      <p class="small muted mb-2">${escapeHtml(prop.storyboard?.workshareSummary || "")}</p>
      ${themes
        .map(
          (th) => `<div class="mt-3">
        <div style="font-weight:600">${escapeHtml(th.factorId)} — ${escapeHtml(th.factorLabel)}</div>
        <div class="small mt-1">${escapeHtml(th.winTheme)}</div>
        <div class="small subtle mt-1">Evidence: ${(th.evidenceIds || []).map(escapeHtml).join(", ") || "—"}</div>
        <ul class="list-dot mt-1">${(th.outline || []).map((o) => `<li>${escapeHtml(o)}</li>`).join("")}</ul>
      </div>`,
        )
        .join("")}
    </div>`),
    );

    for (const [title, key] of [
      ["Executive summary", "executiveSummary"],
      ["Technical", "technical"],
      ["Management", "management"],
      ["Past performance", "pastPerformance"],
      ["Price narrative", "priceNarrative"],
    ]) {
      const body = prop.volumes?.[key] || "";
      wrap.appendChild(
        el(`<div class="card"><div class="section-title" style="margin-top:0">${title}</div>
        <pre class="pre" style="max-height:220px;overflow:auto">${escapeHtml(body.slice(0, 4000))}${body.length > 4000 ? "\n…" : ""}</pre>
      </div>`),
      );
    }
    return wrap;
  }

  return { renderLibrary, renderProposalWorkspace };
}
