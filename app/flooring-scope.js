/**
 * Flooring scope checklist used by the capture overlay and compliance items.
 * Items are capture prompts, not a substitute for reading the spec book.
 */

import { isFlooringOpportunity } from "./flooring-codes.js";

export const FLOORING_SCOPE_ITEMS = [
  {
    id: "fl_demo",
    label: "Demolition / removal of existing floor covering, adhesive, and disposal path identified",
    category: "flooring-scope",
    required: true,
  },
  {
    id: "fl_substrate",
    label: "Substrate prep, patch, moisture, and flatness requirements mapped to the spec",
    category: "flooring-scope",
    required: true,
  },
  {
    id: "fl_product",
    label: "Specified product (or brand-name-or-equal), wear layer, and attic stock confirmed",
    category: "flooring-scope",
    required: true,
  },
  {
    id: "fl_transitions",
    label: "Transitions, cove base, reducers, and terminations counted",
    category: "flooring-scope",
    required: true,
  },
  {
    id: "fl_occupied",
    label: "Occupied-building controls: furniture move, phasing, infection control, after-hours work",
    category: "flooring-scope",
    required: false,
  },
  {
    id: "fl_moisture_test",
    label: "Moisture / RH / pH testing responsibility assigned (owner vs contractor)",
    category: "flooring-scope",
    required: false,
  },
  {
    id: "fl_davis_bacon",
    label: "Davis-Bacon wage determination attached and priced (federal construction over $2,000)",
    category: "flooring-scope",
    required: true,
  },
  {
    id: "fl_bonds",
    label: "Bid / performance / payment bond thresholds checked (FAR 28.102; Utah 5% bid security)",
    category: "flooring-scope",
    required: true,
  },
  {
    id: "fl_license",
    label: "Utah license class checked for the actual scope (vinyl/carpet exemption vs subfloor, hardwood, tile)",
    category: "flooring-scope",
    required: false,
  },
  {
    id: "fl_los",
    label: "If this is a 238 specialty-trade set-aside above the SAT, 75% LOS workshare sketched",
    category: "flooring-scope",
    required: false,
  },
  {
    id: "fl_site_visit",
    label: "Site visit date captured; mandatory visits treated as bid/no-bid gates",
    category: "flooring-scope",
    required: false,
  },
];

export function flooringScopeItemsFor(opp) {
  if (!isFlooringOpportunity(opp)) return [];
  const text = `${opp?.title || ""} ${opp?.descriptionText || ""}`;
  return FLOORING_SCOPE_ITEMS.map((item) => {
    const next = { ...item };
    if (item.id === "fl_occupied") {
      next.required = /occup|furniture|infection|patient|hospital|clinic|va /i.test(text);
    }
    if (item.id === "fl_site_visit") {
      next.required = /site visit|mandatory meeting/i.test(text);
    }
    if (item.id === "fl_davis_bacon") {
      next.required = true;
    }
    if (item.id === "fl_license") {
      next.required = String(opp?.state || "").toUpperCase() === "UT";
    }
    return next;
  });
}

export const FLOORING_SCOPE_STORAGE_KEY = "bidforge-flooring-scope-v1";

export function loadFlooringScopeChecks(noticeId, storage) {
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || !noticeId) return {};
  try {
    const all = JSON.parse(store.getItem(FLOORING_SCOPE_STORAGE_KEY) || "{}");
    return all[noticeId] && typeof all[noticeId] === "object" ? all[noticeId] : {};
  } catch {
    return {};
  }
}

export function saveFlooringScopeChecks(noticeId, checks, storage) {
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || !noticeId) return checks || {};
  let all = {};
  try {
    all = JSON.parse(store.getItem(FLOORING_SCOPE_STORAGE_KEY) || "{}") || {};
  } catch {
    all = {};
  }
  all[noticeId] = checks || {};
  store.setItem(FLOORING_SCOPE_STORAGE_KEY, JSON.stringify(all));
  return all[noticeId];
}
