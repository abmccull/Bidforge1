/** Draft RFIs / questions for the GC. Copy-only — never send from BidForge. */

export function buildGcRfis(shred, checklist, meta = {}) {
  const rfis = [];
  const flags = shred.flags || {};
  const add = (id, topic, question, reason) => {
    rfis.push({
      id,
      topic,
      question,
      reason,
      status: "draft",
      send: false,
    });
  };

  add(
    "RFI-QTY",
    "Quantities",
    `Please confirm whether the flooring contractor is responsible for a full drawing/field takeoff for ${meta.projectName || "this project"}, and whether the invitation quantities are guaranteed.`,
    "Plan quantities are marked verify-only.",
  );

  if (!(shred.quantities || []).some((q) => /transition/i.test(q.item) && q.quantity)) {
    add(
      "RFI-TRANS",
      "Transitions",
      "Please provide transition quantities and profiles at each flooring material change, or confirm they are to be counted from the finish drawings.",
      "Transition quantity was not listed.",
    );
  }

  if (flags.moistureTesting) {
    add(
      "RFI-MOIST",
      "Moisture testing / mitigation",
      "Who furnishes ASTM F2170 / F1869 moisture testing, and who owns moisture mitigation if results exceed the flooring manufacturer's limits?",
      "Moisture language is present but responsibility is often split.",
    );
  } else {
    add(
      "RFI-MOIST",
      "Moisture testing / mitigation",
      "Please confirm moisture testing requirements and who is responsible for mitigation coatings.",
      "No moisture testing language found.",
    );
  }

  add(
    "RFI-PREP",
    "Floor prep",
    "Please confirm the floor-prep allowance or tolerance (for example 1/8 inch in 10 feet) and whether self-leveling beyond that tolerance is by the flooring contractor or by others.",
    "Unspecified prep is a common commercial flooring exclusion.",
  );

  if (flags.atticStock) {
    add(
      "RFI-ATTIC",
      "Attic stock",
      "Please confirm attic-stock percentages by product, dye-lot labeling, and delivery location at substantial completion.",
      "Attic stock is specified and must be carried in the bid.",
    );
  }

  if (shred.alternates?.length) {
    add(
      "RFI-ALT",
      "Alternates",
      `Please confirm whether ${shred.alternates.map((a) => a.id).join(", ")} should be priced separately from the base bid, and whether polished concrete or LVT upgrades replace the base scope.`,
      "Alternates change product and labor.",
    );
  }

  if (flags.orEqual) {
    add(
      "RFI-EQUAL",
      "Or-equal products",
      "If we propose an or-equal to a basis-of-design product, what is the substitution deadline and required comparison data?",
      "Specs allow or-equal products.",
    );
  }

  add(
    "RFI-WAGE",
    "Prevailing wage",
    "Please confirm whether Utah prevailing wage, Davis-Bacon, or certified payroll applies to this privately funded project.",
    flags.prevailingWageUnclear || !flags.prevailingWage
      ? "Wage status is unclear."
      : "Wage language needs confirmation.",
  );

  add(
    "RFI-BOND",
    "Bonding / insurance",
    "Please confirm bid-bond, performance-bond, and payment-bond requirements and the insurance / additional-insured endorsements required with the subcontract.",
    "Bonding and insurance affect commercial terms; pricing stays with Alec.",
  );

  if (meta.scheduleStart || /occupied|night and weekend/i.test(shred.rawText || "")) {
    add(
      "RFI-SCHED",
      "Schedule / phasing",
      "Please confirm finish start, substantial completion, occupied-suite constraints, and whether night or weekend work is required.",
      "Schedule and phasing affect crew planning.",
    );
  }

  const missing = (checklist?.items || []).filter((i) => i.status === "missing");
  for (const m of missing) {
    if (rfis.some((r) => r.topic.toLowerCase().includes(m.category))) continue;
    add(
      `RFI-${m.id.toUpperCase()}`,
      m.label,
      `Please clarify ${m.label.toLowerCase()} for this bid package.`,
      m.detail,
    );
  }

  return {
    generatedAt: new Date().toISOString(),
    disclaimer: "Draft RFIs for Alec to review. BidForge does not send questions or bids to the GC.",
    items: rfis,
  };
}

export function rfisToMarkdown(rfis, meta = {}) {
  const lines = [
    `# Draft RFIs — ${meta.projectName || "Commercial flooring bid"}`,
    "",
    rfis.disclaimer,
    "",
  ];
  for (const r of rfis.items || []) {
    lines.push(`## ${r.id} — ${r.topic}`);
    lines.push(r.question);
    lines.push(`_Why:_ ${r.reason}`);
    lines.push("");
  }
  return lines.join("\n");
}
