/** Grounded commercial scope letter. Prices stay placeholders. Cites library IDs only. */

import { matchPastPerf, evidenceCite } from "../library.js";
import { COMMERCIAL_CAPABILITIES } from "./profile.js";

export const PRICE_PLACEHOLDER = "[PRICE PLACEHOLDER — Alec to complete]";
export const SOURCE_AMOUNT_PLACEHOLDER = "[SOURCE AMOUNT — Alec to confirm]";
const SOURCE_AMOUNT_RE = /\$\s*\d[\d,]*(?:\.\d+)?/g;

export function draftScopeLetter({ shred, checklist, rfis, matrix, library, profile, meta }) {
  const company = profile?.companyName || "Plank & Go LLC";
  const reviewer = profile?.reviewerName || "Alec";
  const oppLike = {
    title: meta.projectName || "Commercial flooring package",
    descriptionText: shred.rawText || "",
    naicsCode: "238330",
  };
  const matched = matchPastPerf(library, oppLike).slice(0, 3);
  const inclusions = buildInclusions(shred, checklist);
  const exclusions = buildExclusions(shred);
  const qualifications = buildQualifications(shred, checklist);

  const letter = `${company}
${profile?.state || "UT"}

DRAFT SCOPE LETTER — FOR ${reviewer.toUpperCase()} REVIEW ONLY
Not a bid submission. Do not send until ${reviewer} reviews, prices, signs, and delivers outside BidForge.

${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}

${meta.gcName || "General Contractor"}
Re: ${meta.projectName || "Commercial flooring"} ${meta.bidNumber ? `(${meta.bidNumber})` : ""}
Location: ${meta.location || "Utah"}
Bid due: ${meta.bidDue || "Confirm with GC"}

${company} proposes to furnish and install the Division 09 flooring scope listed below. This draft is grounded in the pasted invitation/spec text and Library evidence IDs. Pricing is intentionally omitted.

## Base bid
${PRICE_PLACEHOLDER}

## Alternates
${(shred.alternates || []).map((a) => `- ${a.id} (${a.kind}): ${a.text} — ${PRICE_PLACEHOLDER}`).join("\n") || `- No numbered alternates extracted. ${PRICE_PLACEHOLDER}`}

## Inclusions
${inclusions.map((x) => `- ${x}`).join("\n")}

## Exclusions
${exclusions.map((x) => `- ${x}`).join("\n")}

## Qualifications / clarifications
${qualifications.map((x) => `- ${x}`).join("\n")}

## CSI sections read
${(shred.sections || []).map((s) => `- ${s.number} ${s.title}`).join("\n") || "- NEEDS_HUMAN: No CSI sections extracted."}

## Quantities to verify
${(shred.quantities || []).map((q) => `- ${q.item}: ${q.quantity ? `${q.quantity} ${q.unit}` : "not listed"} — VERIFY`).join("\n") || "- NEEDS_HUMAN: Complete a takeoff before pricing."}

## Evidence
${matched.length ? matched.map((pp) => `- ${evidenceCite(pp.id)} ${pp.title}`).join("\n") : "- NEEDS_HUMAN: Add commercial flooring past performance to Library."}
${COMMERCIAL_CAPABILITIES.map((c) => `- ${evidenceCite(c.id)} ${c.text}`).join("\n")}

## Open RFIs (do not send from this app)
${(rfis.items || []).slice(0, 8).map((r) => `- ${r.id}: ${r.question}`).join("\n")}

## Matrix coverage
${(matrix || []).filter((r) => r.mandatory).length} mandatory shredded items. Draft maps CSI and commercial requirements; ${reviewer} confirms coverage before any GC delivery.

Respectfully submitted for internal review,
${reviewer}
${company}
`;

  const priceBlock = `## Price
All figures below are placeholders. BidForge does not invent unit prices, labor rates, or lump sums.

| Item | Amount |
| --- | --- |
| Base bid | ${PRICE_PLACEHOLDER} |
${(shred.alternates || []).map((a) => `| ${a.id} | ${PRICE_PLACEHOLDER} |`).join("\n")}
| Bond (if required) | ${PRICE_PLACEHOLDER} |
`;

  const assembled = `${letter}\n\n${priceBlock}\n`;
  const sourceAmounts = assembled.match(SOURCE_AMOUNT_RE) || [];
  const redactedLetter = redactSourceAmounts(letter);
  const redactedPriceBlock = redactSourceAmounts(priceBlock);
  const fullMarkdown = redactSourceAmounts(assembled);
  assertNoInventedPrices(fullMarkdown);

  return {
    generatedAt: new Date().toISOString(),
    letter: redactedLetter,
    priceBlock: redactedPriceBlock,
    fullMarkdown,
    inclusions,
    exclusions,
    qualifications,
    evidenceUsed: collectEvidenceIds(fullMarkdown),
    needsHuman: (fullMarkdown.match(/NEEDS_HUMAN/g) || []).length,
    pricePlaceholder: PRICE_PLACEHOLDER,
    sourceAmountsRedacted: sourceAmounts.length,
  };
}

function buildInclusions(shred, checklist) {
  const out = [];
  for (const s of shred.sections || []) {
    if (!String(s.number).startsWith("09")) continue;
    if (isAlternateOnlySection(s)) {
      out.push(`Alternate-only: Section ${s.number} — ${s.title} is not in the base bid.`);
      continue;
    }
    out.push(`Section ${s.number} — ${s.title}`);
    if (needsAlternateScopeReview(s)) {
      out.push(
        `NEEDS_HUMAN: Section ${s.number} — ${s.title} mentions alternate work; confirm what belongs in the base bid.`,
      );
    }
  }
  const flags = shred.flags || {};
  if (flags.floorPrep) out.push("Floor prep, patch, and leveling as specified, subject to stated tolerances.");
  if (flags.moistureTesting) out.push("Coordinate specified moisture testing; mitigation only if assigned in the subcontract.");
  if (flags.atticStock) out.push("Specified attic stock, labeled and turned over to Owner.");
  if (flags.submittals) out.push("Product data, samples, and other specified submittals.");
  if (flags.warranty) out.push("Specified manufacturer and installer warranties.");
  out.push("Rubber base and transitions where shown, pending quantity verification.");
  const found = (checklist?.items || []).filter((i) => i.status === "found").map((i) => i.label);
  if (found.length) out.push(`Checklist items marked found: ${found.join("; ")}.`);
  return unique(out);
}

function buildExclusions(shred) {
  const out = [
    "Sales tax treatment, bond premiums, and final lump-sum pricing until Alec completes placeholders.",
    "Hazardous-material abatement unless specifically included.",
    "Work shown as by others / Owner in the invitation.",
    "Moisture mitigation unless testing assigns it to the flooring contractor.",
    "Floor prep beyond specified tolerances unless an allowance is added by Alec.",
    "Overtime / night work unless confirmed and priced by Alec.",
  ];
  const lines = String(shred.rawText || "")
    .split(/\n/)
    .map((l) => l.replace(/^[-*]\s*/, "").trim())
    .filter((l) => /by others|by Owner/i.test(l));
  for (const line of lines.slice(0, 6)) out.push(line);
  return unique(out);
}

function buildQualifications(shred, checklist) {
  const verify = (checklist?.items || []).filter((i) => i.needsHuman).map((i) => i.label);
  return unique([
    "Quantities are not guaranteed; bid is based on field/drawing verification.",
    "Basis-of-design products are assumed unless an accepted or-equal is approved.",
    "This letter is an internal draft for Alec; it is not submitted to the GC by BidForge.",
    "Any dollar amount copied from the invitation or specs is marked for Alec to confirm; it is not a BidForge price.",
    ...verify.map((v) => `NEEDS_HUMAN: ${v}`),
    ...(shred.sections || [])
      .filter(needsAlternateScopeReview)
      .map(
        (s) =>
          `NEEDS_HUMAN: Section ${s.number} — ${s.title} mentions alternate work; confirm what belongs in the base bid.`,
      ),
  ]);
}

function sectionTitle(section) {
  return String(section?.title || "");
}

function mentionsAlternate(title) {
  return /\balternates?\b/i.test(title);
}

function mentionsBaseScope(title) {
  return /\bbase(?:\s+bid)?\b/i.test(title);
}

function isAlternateOnlySection(section) {
  const title = sectionTitle(section);
  if (!mentionsAlternate(title) || mentionsBaseScope(title)) return false;
  return (
    /\(\s*alternates?(?:\s+\d+)?\s*\)/i.test(title) ||
    /\balternates?\s+only\b/i.test(title) ||
    /\balternate\s+\d+\b/i.test(title) ||
    /[-–—:]\s*alternates?(?:\s+\d+)?\s*$/i.test(title)
  );
}

function needsAlternateScopeReview(section) {
  return mentionsAlternate(sectionTitle(section)) && !isAlternateOnlySection(section);
}

export function redactSourceAmounts(text) {
  return String(text || "").replace(SOURCE_AMOUNT_RE, SOURCE_AMOUNT_PLACEHOLDER);
}

function unique(list) {
  return [...new Set(list.filter(Boolean))];
}

function collectEvidenceIds(md) {
  const ids = new Set();
  const re = /\[([A-Z]+-[A-Z0-9]+)\]/g;
  let m;
  while ((m = re.exec(md)) !== null) ids.add(m[1]);
  return [...ids];
}

/** Reject currency amounts that look like invented prices. Source-quoted bond thresholds without $ are allowed. */
export function assertNoInventedPrices(markdown) {
  const invented = String(markdown || "").match(/\$\s*\d[\d,]*(?:\.\d+)?/g) || [];
  if (invented.length) {
    throw new Error(`Invented price detected: ${invented.join(", ")}`);
  }
  return true;
}

export function critiqueCommercialDraft({ draft, matrix, checklist, rfis }) {
  const blockers = [];
  const warnings = [];
  const strengths = [];

  if (!draft?.fullMarkdown) blockers.push("No draft letter generated.");
  if (/\$\s*\d/.test(draft?.fullMarkdown || "")) {
    blockers.push("Draft contains a dollar amount; prices must stay placeholders.");
  }
  if (!(draft?.fullMarkdown || "").includes(PRICE_PLACEHOLDER)) {
    blockers.push("Price placeholders missing from draft.");
  }
  const missing = (checklist?.items || []).filter((i) => i.status === "missing");
  if (missing.length) warnings.push(`${missing.length} checklist items missing from the package.`);
  const verify = (checklist?.items || []).filter((i) => i.status === "verify");
  if (verify.length) warnings.push(`${verify.length} checklist items still need verification.`);
  if ((rfis?.items || []).length) strengths.push(`${rfis.items.length} draft RFIs prepared for Alec.`);
  if ((draft?.evidenceUsed || []).length) strengths.push(`Draft cites ${draft.evidenceUsed.length} evidence IDs.`);
  else warnings.push("Draft cites few or no evidence IDs.");

  const open = (matrix || []).filter((r) => r.mandatory && r.status === "open");
  if (open.length) warnings.push(`${open.length} mandatory matrix items still open after draft.`);

  const readyScore = Math.max(0, 100 - blockers.length * 30 - warnings.length * 8);
  return {
    readyScore: Math.min(100, readyScore),
    blockers,
    warnings,
    strengths,
    canExport: blockers.length === 0,
    humanMustSend: true,
    summarizedAt: new Date().toISOString(),
  };
}
