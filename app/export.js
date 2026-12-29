/**
 * Export compliance matrix + proposal outline for human review.
 * Markdown and DOCX-friendly HTML only — BidForge never submits to the Government.
 */

const REVIEW_ITEMS = [
  {
    id: "human_pursue",
    label: "Human confirmed Pursue (or documented why this draft exists)",
  },
  {
    id: "matrix_open",
    label: "Every mandatory compliance-matrix row is addressed, marked N/A, or has an owner",
  },
  {
    id: "needs_human",
    label: "All NEEDS_HUMAN flags in the draft are resolved or explicitly accepted",
  },
  {
    id: "evidence_ids",
    label: "Past performance and capability claims cite Library evidence IDs only — no invented contracts",
  },
  {
    id: "workshare",
    label: "Technical narrative does not claim the prime self-performs sub/buy/hire lines",
  },
  {
    id: "price_clin",
    label: "Price / CLIN mapping, wage determinations, and quote validity checked by a human",
  },
  {
    id: "section_l",
    label: "Section L format, page limits, volumes, and amendment acknowledgements reviewed",
  },
  {
    id: "eligibility",
    label: "SAM registration, size standard, set-aside, LOS / NMR, and ostensible-sub posture confirmed",
  },
  {
    id: "sign_submit",
    label: "Authorized official will review, edit, sign, and submit outside BidForge",
  },
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mdCell(value) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

function oppHeading(opp = {}) {
  const title = opp.title || "Untitled opportunity";
  const sol = opp.solicitationNumber || opp.noticeId || "—";
  return { title, sol };
}

/**
 * Build a human-review checklist from matrix, critique, and capture checklist state.
 */
export function buildHumanReviewChecklist({
  matrix = [],
  critique = {},
  volumes = {},
  complianceItems = [],
  complianceResponses = {},
} = {}) {
  const openMandatory = (matrix || []).filter((r) => r.mandatory && r.status === "open");
  const needsHuman =
    Number(volumes.needsHuman || critique.needsHuman || 0) ||
    ((volumes.fullMarkdown || "").match(/NEEDS_HUMAN/g) || []).length;
  const requiredOpen = (complianceItems || []).filter((item) => {
    if (!item.required) return false;
    return complianceResponses[item.id] !== "yes" && complianceResponses[item.id] !== "na";
  });

  return REVIEW_ITEMS.map((item) => {
    let status = "review";
    let detail = "Human must confirm before any Government submission.";

    if (item.id === "matrix_open") {
      status = openMandatory.length ? "blocker" : "ready";
      detail = openMandatory.length
        ? `${openMandatory.length} mandatory matrix row(s) still open.`
        : "No mandatory matrix rows remain open.";
    } else if (item.id === "needs_human") {
      const flags = (critique.blockers || []).some((b) => /NEEDS_HUMAN/i.test(b)) || needsHuman > 0;
      status = flags ? "blocker" : volumes.fullMarkdown || critique.readyScore != null ? "ready" : "review";
      detail = flags
        ? `${needsHuman || "One or more"} NEEDS_HUMAN flag(s) remain in the draft.`
        : volumes.fullMarkdown || critique.readyScore != null
          ? "No NEEDS_HUMAN flags reported in the draft."
          : "Run the proposal pipeline, then resolve any NEEDS_HUMAN flags.";
    } else if (item.id === "eligibility") {
      status = requiredOpen.length ? "review" : complianceItems.length ? "ready" : "review";
      detail = requiredOpen.length
        ? `${requiredOpen.length} required capture-checklist item(s) not marked Yes/N/A.`
        : complianceItems.length
          ? "Required capture-checklist items are marked Yes or N/A."
          : "Capture checklist was not included — complete the Compliance tab.";
    }

    return { ...item, status, detail, checked: false };
  });
}

function matrixRows(matrix = []) {
  return (matrix || []).map((row) => ({
    id: row.id || "",
    ref: row.ref || "",
    text: row.text || "",
    section: row.proposalSection || `${row.volume || ""} / ${row.factorId || ""}`.trim(),
    status: row.status || "open",
    mandatory: row.mandatory ? "yes" : "no",
  }));
}

function outlineThemes(storyboard = {}) {
  return (storyboard.themes || []).map((theme) => ({
    factorId: theme.factorId || "",
    factorLabel: theme.factorLabel || "",
    winTheme: theme.winTheme || "",
    evidenceIds: theme.evidenceIds || [],
    outline: theme.outline || [],
  }));
}

/**
 * Markdown export of the compliance matrix, proposal outline, and review checklist.
 */
export function exportComplianceAndOutlineMarkdown({
  opp = {},
  matrix = [],
  storyboard = {},
  critique = {},
  volumes = {},
  complianceItems = [],
  complianceResponses = {},
} = {}) {
  const { title, sol } = oppHeading(opp);
  const checklist = buildHumanReviewChecklist({
    matrix,
    critique,
    volumes,
    complianceItems,
    complianceResponses,
  });
  const rows = matrixRows(matrix);
  const themes = outlineThemes(storyboard);

  const lines = [
    `# BidForge review package`,
    ``,
    `**Opportunity:** ${title}`,
    `**Solicitation:** ${sol}`,
    `**Agency:** ${opp.agency || "—"}`,
    ``,
    `> Internal draft for human review. BidForge never submits proposals to the Government.`,
    ``,
    `## Human-review checklist`,
    ``,
    `Complete every item before treating this package as send-ready.`,
    ``,
  ];

  for (const item of checklist) {
    lines.push(`- [ ] **${item.label}** (${item.status}) — ${item.detail}`);
  }

  lines.push(``, `## Compliance matrix`, ``);
  if (!rows.length) {
    lines.push(`_No matrix rows. Run the proposal pipeline first._`, ``);
  } else {
    lines.push(`| ID | Ref | Requirement | Section | Mandatory | Status |`);
    lines.push(`| --- | --- | --- | --- | --- | --- |`);
    for (const row of rows) {
      lines.push(
        `| ${mdCell(row.id)} | ${mdCell(row.ref)} | ${mdCell(row.text)} | ${mdCell(row.section)} | ${row.mandatory} | ${mdCell(row.status)} |`,
      );
    }
    lines.push(``);
  }

  lines.push(`## Proposal outline`, ``);
  if (storyboard.workshareSummary) {
    lines.push(storyboard.workshareSummary, ``);
  }
  if (!themes.length) {
    lines.push(`_No storyboard outline. Run the proposal pipeline first._`, ``);
  } else {
    for (const theme of themes) {
      lines.push(`### ${theme.factorId} — ${theme.factorLabel}`, ``);
      lines.push(`**Win theme:** ${theme.winTheme}`, ``);
      lines.push(`**Evidence:** ${theme.evidenceIds.join(", ") || "—"}`, ``);
      for (const bullet of theme.outline) {
        lines.push(`- ${bullet}`);
      }
      lines.push(``);
    }
  }

  if (complianceItems.length) {
    lines.push(`## Capture compliance checklist`, ``);
    lines.push(`| ID | Required | Category | Item | Response |`);
    lines.push(`| --- | --- | --- | --- | --- |`);
    for (const item of complianceItems) {
      lines.push(
        `| ${mdCell(item.id)} | ${item.required ? "yes" : "no"} | ${mdCell(item.category)} | ${mdCell(item.label)} | ${mdCell(complianceResponses[item.id] || "unanswered")} |`,
      );
    }
    lines.push(``);
  }

  lines.push(
    `## Sign-off`,
    ``,
    `- Reviewer name: ___________________________`,
    `- Date: ___________________________`,
    `- Authorized official: ___________________________`,
    ``,
    `_Generated by BidForge for internal use. Humans own truth, price, signatures, and submission._`,
    ``,
  );

  return lines.join("\n");
}

/**
 * DOCX-friendly HTML: simple tags, tables, and inline styles Word can open.
 */
export function exportComplianceAndOutlineHtml({
  opp = {},
  matrix = [],
  storyboard = {},
  critique = {},
  volumes = {},
  complianceItems = [],
  complianceResponses = {},
} = {}) {
  const { title, sol } = oppHeading(opp);
  const checklist = buildHumanReviewChecklist({
    matrix,
    critique,
    volumes,
    complianceItems,
    complianceResponses,
  });
  const rows = matrixRows(matrix);
  const themes = outlineThemes(storyboard);

  const tableStyle =
    "border-collapse:collapse;width:100%;margin:12px 0;font-family:Calibri,Arial,sans-serif;font-size:11pt;";
  const thStyle =
    "border:1px solid #444;padding:6px 8px;background:#1f2933;color:#fff;text-align:left;";
  const tdStyle = "border:1px solid #444;padding:6px 8px;vertical-align:top;";

  const checklistHtml = checklist
    .map(
      (item) =>
        `<tr><td style="${tdStyle}">☐</td><td style="${tdStyle}"><strong>${escapeHtml(item.label)}</strong><br/>${escapeHtml(item.status)} — ${escapeHtml(item.detail)}</td></tr>`,
    )
    .join("");

  const matrixHtml = rows.length
    ? `<table style="${tableStyle}"><thead><tr>
        <th style="${thStyle}">ID</th><th style="${thStyle}">Ref</th><th style="${thStyle}">Requirement</th>
        <th style="${thStyle}">Section</th><th style="${thStyle}">Mandatory</th><th style="${thStyle}">Status</th>
      </tr></thead><tbody>${rows
        .map(
          (row) => `<tr>
          <td style="${tdStyle}">${escapeHtml(row.id)}</td>
          <td style="${tdStyle}">${escapeHtml(row.ref)}</td>
          <td style="${tdStyle}">${escapeHtml(row.text)}</td>
          <td style="${tdStyle}">${escapeHtml(row.section)}</td>
          <td style="${tdStyle}">${escapeHtml(row.mandatory)}</td>
          <td style="${tdStyle}">${escapeHtml(row.status)}</td>
        </tr>`,
        )
        .join("")}</tbody></table>`
    : `<p>No matrix rows. Run the proposal pipeline first.</p>`;

  const outlineHtml = themes.length
    ? themes
        .map(
          (theme) => `<h3>${escapeHtml(theme.factorId)} — ${escapeHtml(theme.factorLabel)}</h3>
        <p><strong>Win theme:</strong> ${escapeHtml(theme.winTheme)}</p>
        <p><strong>Evidence:</strong> ${escapeHtml(theme.evidenceIds.join(", ") || "—")}</p>
        <ul>${theme.outline.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`,
        )
        .join("")
    : `<p>No storyboard outline. Run the proposal pipeline first.</p>`;

  const captureHtml = complianceItems.length
    ? `<h2>Capture compliance checklist</h2>
      <table style="${tableStyle}"><thead><tr>
        <th style="${thStyle}">ID</th><th style="${thStyle}">Required</th><th style="${thStyle}">Category</th>
        <th style="${thStyle}">Item</th><th style="${thStyle}">Response</th>
      </tr></thead><tbody>${complianceItems
        .map(
          (item) => `<tr>
          <td style="${tdStyle}">${escapeHtml(item.id)}</td>
          <td style="${tdStyle}">${item.required ? "yes" : "no"}</td>
          <td style="${tdStyle}">${escapeHtml(item.category)}</td>
          <td style="${tdStyle}">${escapeHtml(item.label)}</td>
          <td style="${tdStyle}">${escapeHtml(complianceResponses[item.id] || "unanswered")}</td>
        </tr>`,
        )
        .join("")}</tbody></table>`
    : "";

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="en">
<head>
  <meta charset="utf-8" />
  <title>BidForge review package — ${escapeHtml(sol)}</title>
  <style>
    body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #111; line-height: 1.4; }
    h1 { font-size: 18pt; }
    h2 { font-size: 14pt; margin-top: 18pt; }
    h3 { font-size: 12pt; margin-top: 12pt; }
    p.note { border: 1px solid #888; padding: 8px; }
  </style>
</head>
<body>
  <h1>BidForge review package</h1>
  <p><strong>Opportunity:</strong> ${escapeHtml(title)}<br/>
     <strong>Solicitation:</strong> ${escapeHtml(sol)}<br/>
     <strong>Agency:</strong> ${escapeHtml(opp.agency || "—")}</p>
  <p class="note">Internal draft for human review. BidForge never submits proposals to the Government.</p>

  <h2>Human-review checklist</h2>
  <p>Complete every item before treating this package as send-ready.</p>
  <table style="${tableStyle}"><thead><tr>
    <th style="${thStyle}">Done</th><th style="${thStyle}">Review item</th>
  </tr></thead><tbody>${checklistHtml}</tbody></table>

  <h2>Compliance matrix</h2>
  ${matrixHtml}

  <h2>Proposal outline</h2>
  ${storyboard.workshareSummary ? `<p>${escapeHtml(storyboard.workshareSummary)}</p>` : ""}
  ${outlineHtml}

  ${captureHtml}

  <h2>Sign-off</h2>
  <p>Reviewer name: ___________________________<br/>
     Date: ___________________________<br/>
     Authorized official: ___________________________</p>
  <p><em>Generated by BidForge for internal use. Humans own truth, price, signatures, and submission.</em></p>
</body>
</html>
`;
}
