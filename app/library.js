/** Phase 0 — Evidence / past performance library. Claims must cite these IDs. */

export function emptyPastPerf() {
  return {
    id: "PP-" + Date.now().toString(36).toUpperCase(),
    contractNumber: "",
    title: "",
    agency: "",
    customer: "",
    naics: "",
    value: "",
    startDate: "",
    endDate: "",
    scope: "",
    outcomes: "",
    cpars: "",
    pocName: "",
    pocEmail: "",
    role: "prime",
    tags: [],
  };
}

export function sampleLibrary() {
  return {
    pastPerformance: [
      {
        id: "PP-FLOOR01",
        contractNumber: "COMM-2024-0881",
        title: "Multi-building VCT and carpet replacement",
        agency: "Commercial / State facility",
        customer: "Regional property manager (UT)",
        naics: "238330",
        value: "215000",
        startDate: "2024-03-01",
        endDate: "2024-06-15",
        scope: "Remove and replace resilient flooring and carpet tile across three admin buildings; substrate prep; transitions; cleanup; 1-year workmanship warranty.",
        outcomes: "Completed 4 days early; zero safety incidents; punch list closed in one cycle.",
        cpars: "N/A (commercial). Customer reference available.",
        pocName: "Facilities Director",
        pocEmail: "ref@example.com",
        role: "prime",
        tags: ["flooring", "facilities", "UT"],
      },
      {
        id: "PP-PAINT02",
        contractNumber: "COMM-2025-0142",
        title: "Interior repaint and patch — office campus",
        agency: "Commercial",
        customer: "Office REIT (CO)",
        naics: "238320",
        value: "98000",
        startDate: "2025-01-10",
        endDate: "2025-03-01",
        scope: "Drywall patch, prime, and paint offices and corridors; VOC-compliant materials; after-hours work.",
        outcomes: "Met schedule; no tenant complaints logged.",
        cpars: "N/A",
        pocName: "Property Manager",
        pocEmail: "ref2@example.com",
        role: "prime",
        tags: ["painting", "facilities", "CO"],
      },
      {
        id: "PP-JAN03",
        contractNumber: "SLED-2023-441",
        title: "Janitorial services — municipal offices",
        agency: "Local government",
        customer: "City facilities",
        naics: "561720",
        value: "180000",
        startDate: "2023-07-01",
        endDate: "2025-06-30",
        scope: "Daily and periodic janitorial for ~60k SF; consumables; QC inspections.",
        outcomes: "Contract renewed once; average inspection score 96%.",
        cpars: "N/A (SLED)",
        pocName: "Public Works liaison",
        pocEmail: "ref3@example.com",
        role: "prime",
        tags: ["janitorial", "facilities"],
      },
    ],
    capabilities: [
      { id: "CAP-PM", text: "Program management, scheduling, COR interface, and invoice control for facilities work packages." },
      { id: "CAP-QC", text: "Documented QC checkpoints, photo logs, and punch-list closure under prime direction." },
      { id: "CAP-SUB", text: "Vetted trade subcontractors for flooring, paint, janitorial, and grounds with backup sources." },
      { id: "CAP-SUP", text: "Ability to source facilities MRO and finish materials with markup discipline and brand-name-or-equal compliance." },
    ],
  };
}

export function matchPastPerf(library, opp, tags = []) {
  const hay = `${opp?.title || ""} ${opp?.descriptionText || ""} ${(tags || []).join(" ")}`.toLowerCase();
  const list = library?.pastPerformance || [];
  return list
    .map((pp) => {
      let score = 0;
      for (const t of pp.tags || []) if (hay.includes(String(t).toLowerCase())) score += 2;
      if (pp.naics && String(opp?.naicsCode || "").startsWith(String(pp.naics).slice(0, 4))) score += 2;
      if (hay.includes("floor") && (pp.tags || []).includes("flooring")) score += 2;
      if (hay.includes("paint") && (pp.tags || []).includes("painting")) score += 2;
      if (hay.includes("janitor") && (pp.tags || []).includes("janitorial")) score += 2;
      return { pp, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.pp);
}

export function evidenceCite(id) {
  return `[${id}]`;
}
