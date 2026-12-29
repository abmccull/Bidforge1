/** CSI Division 09 shred overlay. Reuses BidForge shredSolicitation, then adds spec-book structure. */

import { shredSolicitation } from "../shred.js";

export const COMMERCIAL_VOLUMES = [
  { id: "V-SCOPE", label: "Scope and products" },
  { id: "V-SUBMIT", label: "Submittals, warranty, and closeout" },
  { id: "V-COMM", label: "Commercial terms and schedule" },
  { id: "V-PRICE", label: "Price (placeholders)" },
];

export const COMMERCIAL_FACTORS = [
  { id: "F-SCOPE", label: "Scope completeness", weight: null, text: "Scope completeness" },
  { id: "F-SUBMIT", label: "Submittals and warranty", weight: null, text: "Submittals and warranty" },
  { id: "F-COMM", label: "Schedule and commercial terms", weight: null, text: "Schedule and commercial terms" },
  { id: "F-PRICE", label: "Price placeholders", weight: null, text: "Price placeholders" },
];

const CSI_SECTION_RE =
  /(?:^|\n)\s*(?:SECTION\s+)?((?:0[0-9]|[1-4][0-9])\s*\d{2}\s*\d{2}(?:\.\d+)?)\s*[-–—:]?\s*([^\n]{0,90})/gi;

const QTY_RE =
  /([A-Za-z][A-Za-z0-9 /&+-]{1,40}?)\s*[:\-–]\s*([\d,]+(?:\.\d+)?)\s*(SF|SY|LF|sq\.?\s*ft\.?|square feet|linear feet)\b/gi;

const BOD_RE = /basis[- ]of[- ]design[:\s]+([^\n]{5,140})/gi;
const MFG_RE = /\b(Shaw(?: Contract)?|Interface|Tarkett|Johnsonite|Armstrong|Stonhard|Mannington|Mohawk|Patcraft|Forbo|Roppe)\b/gi;

export function parseInvitationMeta(text) {
  const raw = String(text || "");
  const grab = (re) => {
    const m = raw.match(re);
    return m ? m[1].trim() : "";
  };
  return {
    projectName: grab(/Project:\s*([^\n]+)/i) || grab(/PROJECT[:\s]+([^\n]+)/i),
    gcName: grab(/^(?:INVITATION TO BID\s*\n)?([A-Z][^\n]{3,80}Construction[^\n]*)/im) || grab(/GC:\s*([^\n]+)/i),
    bidNumber: grab(/Bid number:\s*([^\n]+)/i) || grab(/Bid\s*#\s*([^\n]+)/i),
    location: grab(/Project location:\s*([^\n]+)/i) || grab(/Location:\s*([^\n]+)/i),
    bidDue: grab(/Bid due:\s*([^\n]+)/i),
    questionsDue: grab(/Questions due:\s*([^\n]+)/i),
    siteWalk: grab(/Pre-bid[^\n:]*:\s*([^\n]+)/i) || grab(/site walk:\s*([^\n]+)/i),
    scheduleStart: grab(/start\s+([A-Z][a-z]+ \d{1,2}, \d{4})/i),
    substantialCompletion: grab(/Substantial completion\s+([A-Z][a-z]+ \d{1,2}, \d{4})/i),
  };
}

export function extractCsiSections(text) {
  const raw = String(text || "");
  const sections = [];
  const re = new RegExp(CSI_SECTION_RE.source, "gi");
  let m;
  while ((m = re.exec(raw)) !== null) {
    const number = normalizeCsi(m[1]);
    const title = (m[2] || "").replace(/^[-–—:\s]+/, "").trim();
    sections.push({
      number,
      title: title || number,
      offset: m.index,
      division: number.slice(0, 2),
    });
  }
  return dedupeSections(sections);
}

export function shredCommercialPackage({ invitationText = "", specText = "", combinedText = "" } = {}) {
  const invitation = String(invitationText || "");
  const spec = String(specText || "");
  const combined = String(combinedText || [invitation, spec].filter(Boolean).join("\n\n"));
  const meta = parseInvitationMeta(invitation || combined);
  const baseShred = shredSolicitation(combined, {
    title: meta.projectName,
    solicitationNumber: meta.bidNumber,
  });
  const sections = extractCsiSections(combined);
  const quantities = extractQuantities(combined);
  const products = extractProducts(combined, sections);
  const flags = extractCommercialFlags(combined);
  const alternates = extractAlternates(combined);
  const requirements = mergeRequirements(baseShred.requirements, sections, combined);

  return {
    meta: {
      ...baseShred.meta,
      ...meta,
      source: "commercial-gc",
      charCount: combined.length,
    },
    baseShred,
    sections,
    quantities,
    products,
    flags,
    alternates,
    requirements,
    factors: COMMERCIAL_FACTORS,
    volumes: COMMERCIAL_VOLUMES,
    instructions: [
      "Treat plan quantities as unverified until field or drawing takeoff.",
      "Leave all pricing as placeholders for Alec to complete.",
      "Do not submit a bid or send RFIs from this workspace.",
    ],
    rawText: combined,
    invitationText: invitation,
    specText: spec,
  };
}

function normalizeCsi(value) {
  const digits = String(value || "").replace(/[^\d.]/g, "");
  if (digits.length >= 6) {
    return `${digits.slice(0, 2)} ${digits.slice(2, 4)} ${digits.slice(4)}`.replace(/\s+/g, " ").trim();
  }
  return String(value || "").replace(/\s+/g, " ").trim();
}

function dedupeSections(sections) {
  const seen = new Set();
  const out = [];
  for (const s of sections) {
    if (seen.has(s.number)) continue;
    seen.add(s.number);
    out.push(s);
  }
  return out;
}

function extractQuantities(text) {
  const out = [];
  const re = new RegExp(QTY_RE.source, "gi");
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({
      item: m[1].replace(/\s+/g, " ").trim(),
      quantity: m[2],
      unit: normalizeUnit(m[3]),
      verify: true,
      source: m[0].trim(),
    });
  }
  if (/quantity not listed|verify from drawings|field-verify|contractor shall field-verify/i.test(text)) {
    out.push({
      item: "Unlisted or drawing quantities",
      quantity: "",
      unit: "",
      verify: true,
      source: "Invitation/specs require quantity verification.",
    });
  }
  return out;
}

function normalizeUnit(unit) {
  const u = String(unit || "").toLowerCase();
  if (/lf|linear/.test(u)) return "LF";
  if (/sy/.test(u)) return "SY";
  return "SF";
}

function extractProducts(text, sections) {
  const products = [];
  const seen = new Set();
  const add = (name, section, source) => {
    const key = `${name}|${section}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    products.push({ name, section: section || "", source: source || name });
  };

  let m;
  const bod = new RegExp(BOD_RE.source, "gi");
  while ((m = bod.exec(text)) !== null) {
    add(m[1].replace(/\.$/, "").trim(), nearestSection(text, m.index, sections), m[0].trim());
  }
  const mfg = new RegExp(MFG_RE.source, "gi");
  while ((m = mfg.exec(text)) !== null) {
    add(m[1], nearestSection(text, m.index, sections), m[0]);
  }

  const tradeHints = [
    [/luxury vinyl|\bLVT\b|resilient tile/i, "LVT / resilient tile"],
    [/carpet tile/i, "Carpet tile"],
    [/sheet vinyl|resilient sheet/i, "Sheet vinyl"],
    [/rubber (?:wall )?base|cove base/i, "Rubber base"],
    [/transition/i, "Transitions"],
    [/resinous|epoxy/i, "Resinous / epoxy flooring"],
    [/polished concrete/i, "Polished concrete"],
  ];
  for (const [re, label] of tradeHints) {
    if (re.test(text)) add(label, "", label);
  }
  return products;
}

function nearestSection(text, offset, sections) {
  let best = "";
  for (const s of sections) {
    if (s.offset <= offset) best = s.number;
  }
  return best;
}

function extractCommercialFlags(text) {
  const hay = String(text || "");
  return {
    moistureTesting: /moisture test|ASTM F2170|ASTM F1869|relative humidity|calcium chloride/i.test(hay),
    moistureMitigation: /moisture mitigation|mitigation coating|vapor/i.test(hay),
    floorPrep: /floor prep|shot-blast|self-level|substrate|grind concrete/i.test(hay),
    atticStock: /attic stock|extra material|maintenance stock/i.test(hay),
    submittals: /submittal|product data|shop drawing/i.test(hay),
    warranty: /warranty/i.test(hay),
    schedule: /schedule|substantial completion|bid due|phasing|night and weekend/i.test(hay),
    prevailingWage: /prevailing wage|davis-bacon|certified payroll/i.test(hay),
    prevailingWageUnclear: /prevailing wage is not stated|confirm with GC/i.test(hay),
    bonding: /\bbond/i.test(hay),
    insurance: /insurance|additional insured/i.test(hay),
    alternates: /alternate\s*\d|add alternate|deduct/i.test(hay),
    exclusions: /by others|not in contract|\bNIC\b|exclusions/i.test(hay),
    orEqual: /\bor equal\b|brand name or equal/i.test(hay),
  };
}

function extractAlternates(text) {
  const out = [];
  const re = /Alternate\s*(\d+)\s*(?:\((Add|Deduct)\))?\s*[:\-–]?\s*([^\n]{8,180})/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({
      id: `ALT-${m[1]}`,
      kind: (m[2] || "").toLowerCase() || "unspecified",
      text: m[3].trim(),
    });
  }
  const byId = new Map();
  for (const alt of out) {
    const prev = byId.get(alt.id);
    if (!prev || (prev.kind === "unspecified" && alt.kind !== "unspecified")) {
      byId.set(alt.id, alt);
    }
  }
  return [...byId.values()];
}

function mergeRequirements(baseRequirements, sections, text) {
  const requirements = (baseRequirements || []).map((r) => ({ ...r }));
  const seen = new Set(requirements.map((r) => r.text.slice(0, 80).toLowerCase()));

  for (const section of sections) {
    const label = `Section ${section.number} ${section.title}`.trim();
    const key = label.slice(0, 80).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    requirements.push({
      id: `R-${requirements.length + 1}`,
      ref: section.number,
      text: `${label} shall be included in the flooring bid unless excluded in writing.`,
      kind: "csi-section",
      mandatory: section.division === "09" || section.number.startsWith("09"),
      sourceOffset: section.offset,
    });
  }

  const extra = [
    [/moisture test/i, "09 05 61", "Moisture testing reports shall be submitted before finish flooring."],
    [/attic stock/i, "ATTIC", "Attic stock shall be furnished, labeled, and turned over to Owner."],
    [/warranty/i, "WARRANTY", "Specified manufacturer and installer warranties shall be included."],
    [/field-verify|verify all quantities/i, "QTY", "Quantities shall be field-verified; plan quantities are not guaranteed."],
  ];
  for (const [re, ref, reqText] of extra) {
    if (!re.test(text)) continue;
    const key = reqText.slice(0, 80).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    requirements.push({
      id: `R-${requirements.length + 1}`,
      ref,
      text: reqText,
      kind: "commercial",
      mandatory: true,
      sourceOffset: null,
    });
  }
  return requirements;
}
