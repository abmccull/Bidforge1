/** Scope checklist for commercial GC flooring bids. */

const CHECKLIST_DEFS = [
  { id: "products", category: "products", label: "Specified products / basis-of-design captured" },
  { id: "quantities", category: "quantities", label: "Quantities listed for verification (do not treat as takeoff)" },
  { id: "alternates", category: "alternates", label: "Alternates identified" },
  { id: "exclusions", category: "exclusions", label: "Exclusions / work by others identified" },
  { id: "moisture", category: "moisture", label: "Moisture testing and mitigation responsibility" },
  { id: "floorPrep", category: "floorPrep", label: "Floor prep, leveling, and substrate tolerances" },
  { id: "atticStock", category: "atticStock", label: "Attic stock percentages and turnover" },
  { id: "submittals", category: "submittals", label: "Submittals (product data, samples, tests)" },
  { id: "warranty", category: "warranty", label: "Manufacturer and installer warranty" },
  { id: "schedule", category: "schedule", label: "Bid due date, start, completion, phasing" },
  { id: "wageBond", category: "wageBond", label: "Prevailing wage and bonding flags" },
];

export function buildScopeChecklist(shred, meta = {}) {
  const flags = shred.flags || {};
  const items = [];

  items.push(item("products", statusFrom(shred.products?.length), detailProducts(shred)));
  items.push(item("quantities", shred.quantities?.length ? "verify" : "missing", detailQuantities(shred)));
  items.push(item("alternates", flags.alternates || shred.alternates?.length ? "found" : "missing", detailAlternates(shred)));
  items.push(item("exclusions", flags.exclusions ? "found" : "verify", detailExclusions(shred)));
  items.push(
    item(
      "moisture",
      flags.moistureTesting ? (flags.moistureMitigation ? "verify" : "found") : "missing",
      flags.moistureTesting
        ? "Moisture testing is specified. Confirm who pays for tests and mitigation if RH is high."
        : "No moisture testing language found — ask the GC before bid.",
    ),
  );
  items.push(
    item(
      "floorPrep",
      flags.floorPrep ? "verify" : "missing",
      flags.floorPrep
        ? "Floor prep / leveling is mentioned. Confirm allowances vs. unspecified prep."
        : "No floor-prep language found — ask the GC.",
    ),
  );
  items.push(
    item(
      "atticStock",
      flags.atticStock ? "found" : "missing",
      flags.atticStock ? atticStockDetail(shred.rawText) : "No attic-stock requirement found.",
    ),
  );
  items.push(
    item(
      "submittals",
      flags.submittals ? "found" : "missing",
      flags.submittals ? "Product data, samples, and related submittals are required." : "No submittal language found.",
    ),
  );
  items.push(
    item(
      "warranty",
      flags.warranty ? "found" : "missing",
      flags.warranty ? warrantyDetail(shred.rawText) : "No warranty language found.",
    ),
  );
  items.push(
    item(
      "schedule",
      flags.schedule || meta.bidDue ? "found" : "missing",
      scheduleDetail(meta, shred.rawText),
    ),
  );
  items.push(item("wageBond", wageBondStatus(flags), wageBondDetail(flags, shred.rawText)));

  return {
    generatedAt: new Date().toISOString(),
    items,
    sections: shred.sections || [],
    products: shred.products || [],
    quantities: shred.quantities || [],
    alternates: shred.alternates || [],
  };
}

function item(id, status, detail) {
  const def = CHECKLIST_DEFS.find((d) => d.id === id);
  return {
    id,
    category: def.category,
    label: def.label,
    status, // found | verify | missing
    detail,
    needsHuman: status !== "found",
  };
}

function statusFrom(n) {
  return n ? "found" : "missing";
}

function detailProducts(shred) {
  const names = (shred.products || []).map((p) => p.name).slice(0, 8);
  const sections = (shred.sections || []).map((s) => `${s.number} ${s.title}`.trim());
  return [names.length ? `Products: ${names.join("; ")}` : "No products extracted.", sections.length ? `CSI: ${sections.join("; ")}` : ""]
    .filter(Boolean)
    .join(" ");
}

function detailQuantities(shred) {
  if (!shred.quantities?.length) return "No quantities found. Takeoff required before pricing.";
  return shred.quantities
    .map((q) => (q.quantity ? `${q.item}: ${q.quantity} ${q.unit} (verify)` : `${q.item} (verify)`))
    .join("; ");
}

function detailAlternates(shred) {
  if (!shred.alternates?.length) return "No numbered alternates found.";
  return shred.alternates.map((a) => `${a.id} ${a.kind}: ${a.text}`).join(" | ");
}

function detailExclusions(shred) {
  const lines = String(shred.rawText || "")
    .split(/\n/)
    .map((l) => l.trim())
    .filter((l) => /by others|exclusion|not in contract|\bNIC\b/i.test(l));
  return lines.slice(0, 6).join(" ") || "Confirm standard flooring exclusions with Alec.";
}

function atticStockDetail(text) {
  const hits = String(text || "").match(/[^\n]*attic stock[^\n]*/gi) || [];
  return hits.slice(0, 4).join(" ") || "Attic stock is required; confirm percentages.";
}

function warrantyDetail(text) {
  const hits = String(text || "").match(/[^\n]*warranty[^\n]*/gi) || [];
  return hits.slice(0, 5).join(" ") || "Warranty language present.";
}

function scheduleDetail(meta, text) {
  const bits = [
    meta.bidDue ? `Bid due: ${meta.bidDue}` : "",
    meta.questionsDue ? `Questions due: ${meta.questionsDue}` : "",
    meta.scheduleStart ? `Start: ${meta.scheduleStart}` : "",
    meta.substantialCompletion ? `Substantial completion: ${meta.substantialCompletion}` : "",
    /night and weekend|occupied/i.test(text) ? "Occupied / after-hours work may apply." : "",
  ].filter(Boolean);
  return bits.join(" · ") || "Schedule dates need confirmation.";
}

function wageBondStatus(flags) {
  if (flags.prevailingWageUnclear) return "verify";
  if (flags.prevailingWage || flags.bonding) return "verify";
  return "missing";
}

function wageBondDetail(flags, text) {
  const bits = [];
  if (flags.prevailingWageUnclear) bits.push("Prevailing wage is not clearly stated — confirm with GC.");
  else if (flags.prevailingWage) bits.push("Prevailing wage / Davis-Bacon language present — confirm applicability.");
  else bits.push("No prevailing-wage language found — confirm with GC.");
  if (flags.bonding) {
    const bondLine = (String(text).match(/[^\n]*bond[^\n]*/i) || [])[0];
    bits.push(bondLine ? bondLine.trim() : "Bonding is mentioned — confirm bid/performance/payment bonds.");
  } else {
    bits.push("No bonding language found — confirm with GC.");
  }
  if (flags.insurance) bits.push("Insurance / additional insured requirements present.");
  return bits.join(" ");
}

export { CHECKLIST_DEFS };
