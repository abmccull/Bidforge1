/** Plank & Go LLC defaults for Commercial Bid Desk. Does not mutate the federal profile. */

export const PLANK_AND_GO_PROFILE = {
  companyName: "Plank & Go LLC",
  reviewerName: "Alec",
  state: "UT",
  city: "Utah",
  trade: "commercial flooring installer",
  trades: [
    "resilient LVT",
    "carpet tile",
    "epoxy",
    "polished concrete",
    "sheet vinyl",
    "rubber base",
    "transitions",
  ],
  licenseNote: "Utah contractor license and insurance certificates to be confirmed by Alec before any GC submission.",
};

export const COMMERCIAL_CAPABILITIES = [
  {
    id: "CAP-FLR",
    text: "Self-perform commercial flooring: resilient LVT, carpet tile, sheet vinyl, rubber base, and transitions.",
  },
  {
    id: "CAP-RES",
    text: "Resinous flooring and polished concrete packages, including moisture testing coordination and floor prep.",
  },
  {
    id: "CAP-QC",
    text: "Documented substrate checks, photo logs, attic-stock turnover, and punch-list closure.",
  },
];

export const COMMERCIAL_PAST_PERFORMANCE = [
  {
    id: "PP-PG-LVT01",
    title: "Medical office LVT, carpet tile, and rubber base",
    customer: "Regional GC (UT commercial)",
    scope: "Furnish and install LVT, carpet tile, rubber base, and transitions in occupied medical office suites.",
    tags: ["flooring", "lvt", "carpet tile", "UT", "commercial"],
  },
  {
    id: "PP-PG-RES02",
    title: "Clinic resinous flooring and moisture mitigation",
    customer: "Healthcare owner via GC (UT)",
    scope: "Resinous flooring with moisture testing, mitigation coating, and integral cove base.",
    tags: ["flooring", "epoxy", "resinous", "UT", "commercial"],
  },
];

export function commercialLibrary(baseLibrary) {
  const pastPerformance = [
    ...COMMERCIAL_PAST_PERFORMANCE,
    ...((baseLibrary && baseLibrary.pastPerformance) || []),
  ];
  const capabilities = [
    ...COMMERCIAL_CAPABILITIES,
    ...((baseLibrary && baseLibrary.capabilities) || []),
  ];
  const seen = new Set();
  return {
    pastPerformance: pastPerformance.filter((pp) => {
      if (seen.has(pp.id)) return false;
      seen.add(pp.id);
      return true;
    }),
    capabilities: capabilities.filter((c) => {
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    }),
  };
}
