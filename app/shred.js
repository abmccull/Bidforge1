/** Phase 1 — Solicitation shred: extract L/M/C-style requirements from text. */

const SHALL_RE = /(?:^|\n)\s*(?:SECTION\s+)?([A-Z0-9.\-]+)?\s*.{0,80}?\b(shall|must|will provide|is required to)\b[^.!\n]{5,220}[.!]/gi;
const FACTOR_RE = /(?:Factor|FACTOR)\s*([0-9]+|[A-Z])\s*[:.\-–—]\s*([^\n]{5,120})/g;
const PAGE_RE = /page\s*limit[^\n]{0,40}?(\d+)\s*pages?/gi;
const VOLUME_RE = /Volume\s+([IVX0-9]+)\s*[:\-–—]?\s*([^\n]{3,80})/gi;

export function shredSolicitation(text, meta = {}) {
  const raw = String(text || "");
  const requirements = [];
  const factors = [];
  const volumes = [];
  const pageLimits = [];
  const seen = new Set();

  // Section-style blocks
  const sectionHints = extractSections(raw);

  let m;
  const shallGlobal = new RegExp(SHALL_RE.source, "gi");
  while ((m = shallGlobal.exec(raw)) !== null) {
    const reqText = m[0].replace(/\s+/g, " ").trim();
    const key = reqText.slice(0, 120).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const id = `R-${requirements.length + 1}`;
    requirements.push({
      id,
      ref: m[1] || inferRef(m.index, sectionHints) || "C/PWS",
      text: reqText.slice(0, 280),
      kind: "shall",
      mandatory: true,
      sourceOffset: m.index,
    });
  }

  // Bullet-like requirements
  const lines = raw.split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^[-*•]\s+.{15,}/.test(line) || /^\d+[.)]\s+.{15,}/.test(line)) {
      if (/\b(shall|must|provide|install|furnish|perform|submit|include)\b/i.test(line)) {
        const key = line.slice(0, 100).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        requirements.push({
          id: `R-${requirements.length + 1}`,
          ref: inferRefFromLine(line) || "C/PWS",
          text: line.replace(/^[-*•]\s+/, "").slice(0, 280),
          kind: "bullet",
          mandatory: /\b(shall|must)\b/i.test(line),
          sourceOffset: null,
        });
      }
    }
  }

  // Evaluation factors: prefer clean Section M quartet
  const factorCandidates = [];
  FACTOR_RE.lastIndex = 0;
  while ((m = FACTOR_RE.exec(raw)) !== null) {
    let label = m[2].trim().replace(/\s+/g, " ");
    label = label.split(/\.\s+Submit|\.\s+Complete|\.\s+Provide/i)[0].trim();
    if (/page limit|volume\s+i\b/i.test(label)) continue;
    factorCandidates.push({ id: "F-" + m[1], label: label.slice(0, 80), weight: null, text: m[0].trim().slice(0, 160) });
  }
  const pick = (re, id, fallback) => {
    const hit = factorCandidates.find((f) => re.test(f.label));
    return hit ? { ...hit, id, label: fallback } : { id, label: fallback, weight: null, text: fallback };
  };
  if (/section\s+m|evaluation factor/i.test(raw) || factorCandidates.length) {
    factors.push(
      pick(/technical/i, "F-1", "Technical Approach"),
      pick(/manage/i, "F-2", "Management Approach"),
      pick(/past\s*perf/i, "F-3", "Past Performance"),
      pick(/price|cost/i, "F-4", "Price"),
    );
  } else {
    factors.push(
      { id: "F-1", label: "Technical Approach", weight: null, text: "Technical Approach" },
      { id: "F-2", label: "Management Approach", weight: null, text: "Management Approach" },
      { id: "F-3", label: "Past Performance", weight: null, text: "Past Performance" },
      { id: "F-4", label: "Price", weight: null, text: "Price" },
    );
  }

  VOLUME_RE.lastIndex = 0;
  while ((m = VOLUME_RE.exec(raw)) !== null) {
    volumes.push({ id: `V-${m[1]}`, label: m[2].trim() });
  }
  if (!volumes.length) {
    volumes.push(
      { id: "V-I", label: "Technical / Management" },
      { id: "V-II", label: "Past Performance" },
      { id: "V-III", label: "Price" },
    );
  }

  PAGE_RE.lastIndex = 0;
  while ((m = PAGE_RE.exec(raw)) !== null) {
    pageLimits.push({ pages: Number(m[1]), context: m[0].slice(0, 80) });
  }

  const instructions = extractInstructions(raw);

  return {
    meta: {
      title: meta.title || "",
      solicitationNumber: meta.solicitationNumber || "",
      shreddedAt: new Date().toISOString(),
      charCount: raw.length,
    },
    requirements,
    factors,
    volumes,
    pageLimits,
    instructions,
    rawText: raw,
  };
}

function extractSections(text) {
  const map = [];
  const re = /(?:^|\n)\s*(SECTION\s+[A-Z0-9]+|[LC]\.[0-9]+|PWS\s*[0-9.]+)\s*[:.\-–—]?\s*([^\n]{0,80})/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    map.push({ offset: m.index, ref: m[1].trim(), title: (m[2] || "").trim() });
  }
  return map;
}

function inferRef(offset, hints) {
  if (offset == null) return null;
  let best = null;
  for (const h of hints) {
    if (h.offset <= offset) best = h.ref;
  }
  return best;
}

function inferRefFromLine(line) {
  const m = line.match(/\b((?:C|L|M|H|PWS)[\s.]*[0-9.]+)\b/i);
  return m ? m[1] : null;
}

function extractInstructions(text) {
  const out = [];
  if (/11[\s-]*point|Times New Roman|Arial/i.test(text)) out.push("Follow stated font/size rules in Section L.");
  if (/page limit/i.test(text)) out.push("Observe page limits; excess pages may not be evaluated.");
  if (/SAM|System for Award Management/i.test(text)) out.push("Maintain active SAM registration and accurate reps.");
  if (/amendment/i.test(text)) out.push("Acknowledge all amendments.");
  if (/site visit/i.test(text)) out.push("Address site visit requirements if mandatory.");
  return out;
}

/** Build a demo full-text RFP body from an opportunity when user has no upload */
export function synthesizeRfpText(opp) {
  return `
SOLICITATION ${opp.solicitationNumber || opp.noticeId}
${opp.title}

SECTION B — SUPPLIES OR SERVICES AND PRICES
CLIN 0001 — Performance of work as described in Section C. Firm-fixed-price.

SECTION C — DESCRIPTION / SPECIFICATIONS / PWS
C.1 The Contractor shall perform all work described herein.
C.2 The Contractor shall provide management, supervision, labor, materials, and equipment necessary to complete the requirement.
C.3 The Contractor shall comply with applicable wage determinations when specified.
C.4 The Contractor shall protect government property and restore work areas daily.
C.5 The Contractor shall submit a quality control plan within 10 calendar days after award.
C.6 The Contractor shall designate a project manager as point of contact for the COR.

Project description:
${opp.descriptionText || opp.title}

SECTION H — SPECIAL CONTRACT REQUIREMENTS
H.1 The Contractor shall maintain required insurance.
H.2 The Contractor shall not subcontract the primary and vital requirements in a manner that creates unusual reliance on a single subcontractor without disclosure.

SECTION L — INSTRUCTIONS TO OFFERORS
L.1 Volume I — Technical and Management Approach (page limit 15 pages). Factor 1: Technical Approach. Factor 2: Management Approach.
L.2 Volume II — Past Performance (page limit 10 pages). Factor 3: Past Performance. Submit up to three recent relevant contracts.
L.3 Volume III — Price. Factor 4: Price. Complete pricing schedule for CLIN structure.
L.4 Font shall be no smaller than 11-point. Offerors shall be registered in SAM.
L.5 Proposals shall address each evaluation factor clearly.

SECTION M — EVALUATION FACTORS FOR AWARD
Factor 1: Technical Approach — understanding of PWS, methods, schedule, quality.
Factor 2: Management Approach — organization, QC, subcontractor management, communication with COR.
Factor 3: Past Performance — relevance, recency, quality of performance on similar work.
Factor 4: Price — completeness and reasonableness.

Award will be made to the responsible offeror whose proposal represents the best value.
`.trim();
}
