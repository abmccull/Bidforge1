/** Phases 2–H: matrix, storyboard, grounded drafts, critic, export, price narrative. */

import { matchPastPerf, evidenceCite } from "./library.js";
import { synthesizeRfpText, shredSolicitation } from "./shred.js";

export function buildMatrix(shred, factors) {
  const vols = shred.volumes?.length
    ? shred.volumes
    : [
        { id: "V-I", label: "Technical / Management" },
        { id: "V-II", label: "Past Performance" },
        { id: "V-III", label: "Price" },
      ];
  const fac = factors || shred.factors || [];
  return (shred.requirements || []).map((r, idx) => {
    const isPP = /past performance|reference|contract number/i.test(r.text);
    const isPrice = /price|CLIN|cost|invoice/i.test(r.text);
    const isMgmt = /manage|QC|quality control|project manager|COR|subcontract/i.test(r.text);
    let volume = vols[0]?.id || "V-I";
    let factorId = fac[0]?.id || "F-1";
    if (isPP) {
      volume = vols.find((v) => /past/i.test(v.label))?.id || "V-II";
      factorId = fac.find((f) => /past/i.test(f.label))?.id || factorId;
    } else if (isPrice) {
      volume = vols.find((v) => /price|cost/i.test(v.label))?.id || "V-III";
      factorId = fac.find((f) => /price/i.test(f.label))?.id || factorId;
    } else if (isMgmt) {
      factorId = fac.find((f) => /manage/i.test(f.label))?.id || factorId;
    }
    return {
      ...r,
      volume,
      factorId,
      proposalSection: `${volume} / ${factorId}`,
      status: "open", // open | addressed | na
      evidenceIds: [],
      notes: "",
      order: idx,
    };
  });
}

export function buildStoryboard(shred, library, opp, breakdown) {
  const factors = shred.factors || [];
  const matchedPP = matchPastPerf(library, opp).slice(0, 3);
  const themes = [];

  for (const f of factors) {
    if (/price/i.test(f.label)) {
      themes.push({
        factorId: f.id,
        factorLabel: f.label,
        winTheme: "Complete, quote-supported pricing aligned to CLIN structure and technical staffing.",
        proofPlan: ["Margin sketch", "Sub/vendor quotes", "Work breakdown"],
        evidenceIds: [],
        outline: [
          "Price build-up summary",
          "CLIN crosswalk",
          "Assumptions and exclusions",
        ],
      });
    } else if (/past/i.test(f.label)) {
      themes.push({
        factorId: f.id,
        factorLabel: f.label,
        winTheme: "Recent, relevant facilities performance under the proposing entity with verifiable references.",
        proofPlan: matchedPP.map((p) => p.id),
        evidenceIds: matchedPP.map((p) => p.id),
        outline: matchedPP.length
          ? matchedPP.map((p) => `${p.id}: ${p.title}`)
          : ["NEEDS_HUMAN: Add past performance records to Library"],
      });
    } else if (/manage/i.test(f.label)) {
      themes.push({
        factorId: f.id,
        factorLabel: f.label,
        winTheme: "Prime retains PM/QC and COR interface; subs execute defined trades under documented oversight.",
        proofPlan: ["CAP-PM", "CAP-QC", "CAP-SUB", "Workshare matrix"],
        evidenceIds: ["CAP-PM", "CAP-QC", "CAP-SUB"],
        outline: [
          "Organization and responsible manager",
          "QC and inspection cadence",
          "Subcontractor management and backup sources",
          "COR communication and reporting",
        ],
      });
    } else {
      themes.push({
        factorId: f.id,
        factorLabel: f.label,
        winTheme: "PWS-aligned methods, schedule, and quality for this specific scope.",
        proofPlan: ["PWS mapping", "Schedule logic", matchedPP[0]?.id].filter(Boolean),
        evidenceIds: matchedPP[0] ? [matchedPP[0].id] : [],
        outline: [
          "Understanding of requirement",
          "Technical method by major work element",
          "Schedule and milestones",
          "Materials/quality standards",
          "Risks and mitigations",
        ],
      });
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    themes,
    workshareSummary: summarizeWorkshare(breakdown),
    matchedPastPerformance: matchedPP.map((p) => p.id),
  };
}

function summarizeWorkshare(breakdown) {
  if (!breakdown?.length) return "Complete Structure tab to lock workshare constraints.";
  const counts = { prime: 0, sub: 0, buy: 0, hire: 0 };
  for (const l of breakdown) counts[l.owner] = (counts[l.owner] || 0) + 1;
  return `Workshare lines — prime: ${counts.prime || 0}, sub: ${counts.sub || 0}, buy: ${counts.buy || 0}, hire: ${counts.hire || 0}. Drafts must not claim prime self-performs sub/buy lines.`;
}

export function generateVolumes({ opp, profile, shred, matrix, storyboard, library, breakdown, margin, quotes }) {
  const name = profile.companyName || "Offeror";
  const ppList = matchPastPerf(library, opp);
  const story = storyboard || buildStoryboard(shred, library, opp, breakdown);
  const constraints = story.workshareSummary;

  const exec = `# Executive Summary

${name} submits this proposal for **${opp.title}** (${opp.solicitationNumber || opp.noticeId}).

We will perform as **prime contractor** with clear management control: project management, quality control, schedule, and COR interface retained by ${name}. Field execution uses vetted subcontractors and vendors as mapped in our workshare plan. ${constraints}

**Evaluation alignment**
${(story.themes || []).map((t) => `- **${t.factorLabel}:** ${t.winTheme}`).join("\n")}

This draft is generated for internal review. Authorized official approval is required before any Government submission.
`;

  const techTheme = story.themes.find((t) => /tech/i.test(t.factorLabel)) || story.themes[0];
  const technical = `# Volume — Technical Approach (${techTheme?.factorId || "F-1"})

## Understanding
We understand the Government requires performance consistent with the PWS/description for: ${opp.title}.

${(opp.descriptionText || "").slice(0, 600)}

## Method
Our technical method follows the work elements below. **Prime does not claim self-performance of lines assigned to sub/buy/hire.**

${(breakdown || [])
  .map(
    (l) =>
      `- **${l.owner.toUpperCase()}** (${l.category}): ${l.description}${l.tradeOrVendorHint ? ` [${l.tradeOrVendorHint}]` : ""}`,
  )
  .join("\n") || "- Complete Structure tab for element-level method."}

## Schedule and quality
- Kickoff and baseline schedule within 10 business days of NTP (or as specified).
- QC checkpoints and photo/log documentation prior to acceptance.
- Punch-list closure under prime direction ${evidenceCite("CAP-QC")}.

## Proof points
${(techTheme?.evidenceIds || []).map((id) => `- Evidence ${evidenceCite(id)}`).join("\n") || "- NEEDS_HUMAN: Link past performance in Library for stronger technical relevance."}

## Risks and mitigations
- Sub capacity → backup trade partners on bench.
- Material lead time → early order; brand-name-or-equal alternates where allowed.
- Access constraints → coordinate with COR; off-hours if required by PWS.
`;

  const mgmtTheme = story.themes.find((t) => /manage/i.test(t.factorLabel));
  const management = `# Volume — Management Approach (${mgmtTheme?.factorId || "F-2"})

## Organization
${name} provides a single accountable Project Manager for COR communication, schedule control, subcontractor direction, and invoice accuracy ${evidenceCite("CAP-PM")}.

## Quality control
Documented inspections, deficiency tracking, and acceptance support ${evidenceCite("CAP-QC")}.

## Subcontractor management
Trade work is subcontracted under written work orders aligned to the PWS. We maintain backup sources ${evidenceCite("CAP-SUB")}. ${constraints}

## Reporting
Status cadence as required by the solicitation; issue log with owners and due dates.

## Compliance posture
We will observe applicable limitations on subcontracting and avoid unusual reliance on a single ostensible subcontractor. Supply set-asides will be screened for nonmanufacturer rule applicability before final pricing strategy.
`;

  const pastPerf = `# Volume — Past Performance (${story.themes.find((t) => /past/i.test(t.factorLabel))?.factorId || "F-3"})

The following references are drawn **only** from the Offeror's evidence library. No contracts are invented.

${ppList.length ? ppList.slice(0, 3).map((pp) => formatPP(pp)).join("\n\n") : "**NEEDS_HUMAN:** No matching past performance in Library. Add commercial/federal references before submission."}

## Relevance statement
Selected references emphasize facilities trades and managed delivery similar to this solicitation's deal shape. Where federal CPARS are unavailable (commercial/SLED), customer points of contact are listed for verification.
`;

  const price = generatePriceNarrative({ opp, profile, margin, quotes, breakdown });

  const fullMarkdown = [exec, technical, management, pastPerf, price].join("\n\n---\n\n");

  return {
    generatedAt: new Date().toISOString(),
    executiveSummary: exec,
    technical,
    management,
    pastPerformance: pastPerf,
    priceNarrative: price,
    fullMarkdown,
    evidenceUsed: collectEvidenceIds(fullMarkdown),
    needsHuman: (fullMarkdown.match(/NEEDS_HUMAN/g) || []).length,
  };
}

function formatPP(pp) {
  return `### ${evidenceCite(pp.id)} ${pp.title}
- **Contract:** ${pp.contractNumber || "—"}
- **Customer:** ${pp.customer || pp.agency || "—"}
- **Value:** ${pp.value || "—"}
- **Period:** ${pp.startDate || "—"} to ${pp.endDate || "—"}
- **Role:** ${pp.role || "—"}
- **Scope:** ${pp.scope || "—"}
- **Outcomes:** ${pp.outcomes || "—"}
- **POC:** ${pp.pocName || "—"} ${pp.pocEmail || ""}`;
}

export function generatePriceNarrative({ opp, profile, margin, quotes, breakdown }) {
  const m = margin || {};
  const lines = (breakdown || [])
    .map((l) => {
      const q = quotes?.[l.id];
      return `- ${l.description} (${l.owner}/${l.category}): quote/est ${q || l.estCost || "TBD"}`;
    })
    .join("\n");

  return `# Volume — Price Narrative

## Build-up
Price is built from subcontractor/vendor quotes and estimates, plus prime management/QC effort, plus target fee.

| Element | Amount |
|--------|--------|
| Labor cost | ${fmt(m.laborCost)} |
| Material cost | ${fmt(m.materialCost)} |
| Other | ${fmt(m.otherCost)} |
| Fee / margin | ${fmt(m.feeOrMargin)} |
| **Target bid** | **${fmt(m.bidTarget)}** |
| Walk-away | ${fmt(m.walkAway)} |

## Line detail
${lines || "- Complete Structure and Quotes tabs."}

## Consistency statement
Technical approach workshare (prime/sub/buy/hire) is intended to align with this cost build-up. **NEEDS_HUMAN:** Validate CLIN mapping to Section B before submission; confirm wage determinations and bonding costs if required.

## Assumptions
- Firm-fixed-price unless solicitation states otherwise.
- Quotes valid through proposal validity period — refresh if expired.
- No contingency beyond stated fee without human approval.
`;
}

function fmt(n) {
  if (n == null || n === "") return "—";
  const x = Number(n);
  if (!Number.isFinite(x)) return String(n);
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(x);
}

function collectEvidenceIds(md) {
  const ids = new Set();
  const re = /\[([A-Z]+-[A-Z0-9]+)\]/g;
  let m;
  while ((m = re.exec(md)) !== null) ids.add(m[1]);
  return [...ids];
}

export function critiqueProposal({ volumes, matrix, library, profile }) {
  const blockers = [];
  const warnings = [];
  const strengths = [];

  const open = (matrix || []).filter((r) => r.mandatory && r.status === "open");
  if (open.length) blockers.push(`${open.length} mandatory matrix items still open.`);

  const needs = volumes?.needsHuman || 0;
  if (needs > 0) blockers.push(`${needs} NEEDS_HUMAN flags in draft volumes.`);

  const pp = library?.pastPerformance || [];
  if (!pp.length) blockers.push("Past performance library is empty.");
  else strengths.push(`${pp.length} past performance records available.`);

  if (!(profile?.companyName || "").trim()) warnings.push("Company legal name missing on profile.");

  const evidence = volumes?.evidenceUsed || [];
  if (evidence.length) strengths.push(`Draft cites ${evidence.length} evidence IDs.`);
  else warnings.push("Draft cites few or no evidence IDs.");

  const md = volumes?.fullMarkdown || "";
  if (/world-class|cutting-edge|best-in-class/i.test(md)) warnings.push("Generic marketing phrases detected — prefer measurable proof.");

  if (!volumes?.priceNarrative || /Target bid.*—/.test(volumes.priceNarrative)) {
    warnings.push("Price narrative incomplete — run Margin sketch.");
  }

  const readyScore = Math.max(
    0,
    100 - blockers.length * 25 - warnings.length * 8 + Math.min(20, evidence.length * 4),
  );

  return {
    readyScore: Math.min(100, readyScore),
    blockers,
    warnings,
    strengths,
    canExport: blockers.length === 0,
    summarizedAt: new Date().toISOString(),
  };
}

export function markMatrixAddressed(matrix, volumes) {
  const md = (volumes?.fullMarkdown || "").toLowerCase();
  return (matrix || []).map((row) => {
    const tokens = row.text.toLowerCase().split(/\W+/).filter((w) => w.length > 5).slice(0, 6);
    const hits = tokens.filter((t) => md.includes(t)).length;
    if (row.status === "na") return row;
    if (hits >= Math.min(3, tokens.length)) return { ...row, status: "addressed" };
    return row;
  });
}

export function runFullProposalPipeline({ opp, profile, library, breakdown, margin, quotes, solicitationText }) {
  const text = solicitationText?.trim() ? solicitationText : synthesizeRfpText(opp);
  const shred = shredSolicitation(text, {
    title: opp.title,
    solicitationNumber: opp.solicitationNumber || opp.noticeId,
  });
  let matrix = buildMatrix(shred);
  const storyboard = buildStoryboard(shred, library, opp, breakdown);
  const volumes = generateVolumes({
    opp,
    profile,
    shred,
    matrix,
    storyboard,
    library,
    breakdown,
    margin,
    quotes,
  });
  matrix = markMatrixAddressed(matrix, volumes);
  const critique = critiqueProposal({ volumes, matrix, library, profile });
  return { shred, matrix, storyboard, volumes, critique, solicitationText: text };
}

export { synthesizeRfpText, shredSolicitation };
