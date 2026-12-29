/**
 * NAICS / PSC catalog for flooring capture.
 * Labels match Census NAICS 2022, 13 CFR 121.201, and the April 2025 PSC Manual.
 * See docs/research/federal-flooring-opportunities-2026-12.md.
 */

export const FLOORING_NAICS = [
  {
    code: "238330",
    title: "Flooring Contractors",
    sizeStandard: "$19.0 million average annual receipts",
    role: "primary",
  },
  {
    code: "238340",
    title: "Tile and Terrazzo Contractors",
    sizeStandard: "$19.0 million average annual receipts",
    role: "adjacent",
  },
  {
    code: "238390",
    title: "Other Building Finishing Contractors",
    sizeStandard: "$19.0 million average annual receipts",
    role: "adjacent",
  },
  {
    code: "238320",
    title: "Painting and Wall Covering Contractors",
    sizeStandard: "$19.0 million average annual receipts",
    role: "adjacent",
  },
  {
    code: "236220",
    title: "Commercial and Institutional Building Construction",
    sizeStandard: "$45.0 million average annual receipts",
    role: "gc-prime",
  },
  {
    code: "238190",
    title: "Other Foundation, Structure, and Building Exterior Contractors",
    sizeStandard: "$19.0 million average annual receipts",
    role: "adjacent",
  },
];

export const FLOORING_PSC = [
  { code: "Z2JZ", title: "Repair or Alteration of Miscellaneous Buildings", kind: "service" },
  { code: "Z2AA", title: "Repair or Alteration of Office Buildings", kind: "service" },
  { code: "Z2AB", title: "Repair or Alteration of Conference Space and Facilities", kind: "service" },
  { code: "Z2AZ", title: "Repair or Alteration of Other Administrative Facilities and Service Buildings", kind: "service" },
  { code: "Z1JZ", title: "Maintenance of Miscellaneous Buildings", kind: "service" },
  { code: "Y1JZ", title: "Construction of Miscellaneous Buildings", kind: "service" },
  { code: "7220", title: "Floor Coverings", kind: "product" },
  { code: "5510", title: "Lumber and Related Basic Wood Materials (includes wood flooring)", kind: "product" },
  { code: "5675", title: "Nonwood Construction Lumber and Related Materials (includes flooring)", kind: "product" },
  { code: "5620", title: "Tile, Brick and Block (includes ceramic floor tile)", kind: "product" },
];

export const FILTER_PRESETS = [
  {
    id: "ut-flooring",
    label: "Utah flooring (238330)",
    ncode: "238330",
    ccode: "",
    state: "UT",
    keywords: "flooring",
  },
  {
    id: "ut-tile",
    label: "Utah tile (238340)",
    ncode: "238340",
    ccode: "",
    state: "UT",
    keywords: "tile",
  },
  {
    id: "z2jz-floor",
    label: "PSC Z2JZ + floor",
    ncode: "",
    ccode: "Z2JZ",
    state: "",
    keywords: "floor",
  },
  {
    id: "supply-7220",
    label: "Floor coverings supply (7220)",
    ncode: "",
    ccode: "7220",
    state: "",
    keywords: "",
  },
];

const NAICS_RE = /^\d{2,6}$/;
const PSC_RE = /^[A-Za-z0-9]{1,8}$/;

export function normalizeNaics(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  return NAICS_RE.test(value) ? value : "";
}

export function normalizePsc(raw) {
  const value = String(raw || "").trim().toUpperCase();
  if (!value) return "";
  return PSC_RE.test(value) ? value : "";
}

export function naicsLabel(code) {
  const hit = FLOORING_NAICS.find((row) => row.code === code);
  return hit ? `${hit.code} ${hit.title}` : code || "";
}

export function pscLabel(code) {
  const key = String(code || "").toUpperCase();
  const hit = FLOORING_PSC.find((row) => row.code === key);
  return hit ? `${hit.code} ${hit.title}` : key;
}

/**
 * Client-side NAICS / PSC match. Empty filter means pass.
 * NAICS filter matches if the opportunity code starts with the filter (so 2383 matches 238330).
 */
export function opportunityMatchesCodes(opp, filters = {}) {
  const ncode = normalizeNaics(filters.ncode);
  const ccode = normalizePsc(filters.ccode);
  if (ncode) {
    const oppNaics = String(opp?.naicsCode || "").trim();
    if (!oppNaics.startsWith(ncode)) return false;
  }
  if (ccode) {
    const oppPsc = String(opp?.classificationCode || "").trim().toUpperCase();
    if (oppPsc !== ccode) return false;
  }
  return true;
}

const FLOORING_TITLE_RE =
  /\b(flooring|floor covering|carpet|lvt|lvp|vct|resilient tile|hardwood floor|luxury vinyl)\b/;
const FLOORING_INSTALL_RE =
  /\b(install|replace|removal|remove|resurface|refinish).{0,48}\b(flooring|carpet|lvt|lvp|vct|resilient tile|hardwood)\b|\b(flooring|carpet|lvt|lvp|vct).{0,48}\b(install|replacement|replace)\b/;

export function isFlooringOpportunity(opp) {
  const naics = String(opp?.naicsCode || "");
  if (naics.startsWith("238330") || naics.startsWith("238340")) return true;
  const title = String(opp?.title || "").toLowerCase();
  if (FLOORING_TITLE_RE.test(title)) return true;
  // Description-only: require install/replace language so "protect flooring" on a paint job does not match.
  const desc = String(opp?.descriptionText || "").toLowerCase();
  return FLOORING_INSTALL_RE.test(desc);
}
