/** Guided compliance checklists by deal shape + set-aside. */

import { flooringScopeItemsFor } from "./flooring-scope.js";

export function buildComplianceChecklist(opp, shape, breakdown) {
  const sa = (opp.typeOfSetAside || "").toUpperCase();
  const isSetAside = sa && sa !== "NONE" && sa !== "UNRESTRICTED";
  const items = [];

  items.push({
    id: "sam_reps",
    label: "SAM registration current; socioeconomic reps match proposing entity",
    category: "eligibility",
    required: true,
  });
  items.push({
    id: "size_standard",
    label: "Confirm size standard for the solicitation NAICS; no affiliation blow-up with related firms",
    category: "eligibility",
    required: true,
  });
  items.push({
    id: "cert_match",
    label: `Set-aside (${opp.typeOfSetAsideDescription || sa || "none"}) matches active certifications claimed`,
    category: "eligibility",
    required: isSetAside,
  });

  if (["trade-sub", "light-ops", "hybrid", "furnish-install"].includes(shape) && isSetAside) {
    items.push({
      id: "los_plan",
      label: "Limitations on subcontracting: documented prime workshare (PM/QC/admin) and similarly situated entity strategy if used",
      category: "workshare",
      required: true,
    });
  }

  if (shape === "supply" || (shape === "furnish-install" && /furnish|supply|materials/i.test(opp.descriptionText || ""))) {
    items.push({
      id: "nmr",
      label: "Nonmanufacturer rule reviewed if this is a supply set-aside (manufacturer status or exception)",
      category: "supply",
      required: isSetAside && shape === "supply",
    });
    items.push({
      id: "brand_equal",
      label: "Brand-name-or-equal / salient characteristics understood for materials CLINs",
      category: "supply",
      required: false,
    });
  }

  items.push({
    id: "ostensible",
    label: "No single sub performs primary and vital requirements with unusual reliance (ostensible sub risk)",
    category: "workshare",
    required: true,
  });

  if (breakdown?.length) {
    const labor = breakdown.filter((l) => l.category === "labor");
    const subOnly = labor.length && labor.every((l) => l.owner === "sub" || l.owner === "hire");
    if (subOnly) {
      items.push({
        id: "prime_labor",
        label: "Prime retains managerial control: named PM/QC on prime payroll or under prime direction",
        category: "workshare",
        required: true,
      });
    }
  }

  items.push({
    id: "wages",
    label: "Davis-Bacon / SCA wage determination identified and priced if applicable",
    category: "labor",
    required: /davis-bacon|sca |wage determination/i.test(opp.descriptionText || ""),
  });
  items.push({
    id: "bonding",
    label: "Bonding requirement checked; capacity available if bid/performance bond required",
    category: "financial",
    required: /bond/i.test(opp.descriptionText || ""),
  });
  items.push({
    id: "licenses",
    label: "Trade licenses / facility clearances / driver requirements mapped to sub or hire",
    category: "capability",
    required: false,
  });
  items.push({
    id: "site_visit",
    label: "Site visit completed or waived if mandatory",
    category: "capture",
    required: /mandatory site visit|site visit mandatory/i.test(opp.descriptionText || ""),
  });
  items.push({
    id: "pricing_support",
    label: "Sub/vendor quotes or rate cards support the margin sketch (not pure guess)",
    category: "pricing",
    required: true,
  });
  items.push({
    id: "proposal_narrative",
    label: "Proposal narrative claims only what the proposing entity and team can defend",
    category: "proposal",
    required: true,
  });

  for (const scopeItem of flooringScopeItemsFor(opp)) {
    items.push(scopeItem);
  }

  return items;
}

export function complianceScore(items, responses = {}) {
  const required = items.filter((i) => i.required);
  if (!required.length) return { pct: 100, done: 0, total: 0, blockers: [] };
  let done = 0;
  const blockers = [];
  for (const i of required) {
    const r = responses[i.id];
    if (r === "yes") done++;
    else if (r === "no") blockers.push(i.label);
  }
  return {
    pct: Math.round((done / required.length) * 100),
    done,
    total: required.length,
    blockers,
  };
}
