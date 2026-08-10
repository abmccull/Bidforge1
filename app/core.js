/** Deal-shape, model score, breakdown, margin, compliance, heuristic packages. */

const SHAPE_KEYWORDS = {
  "trade-sub": [
    "paint", "painting", "floor", "flooring", "vct", "carpet", "janitorial", "custodial",
    "grounds", "landscap", "mowing", "drywall", "wall repair", "strip and wax", "tile",
  ],
  "light-ops": [
    "shuttle", "courier", "driver", "vehicle", "transport", "mail run", "passenger",
  ],
  supply: [
    "furnish", "consumable", "mro", "supply", "supplies", "catalog", "brand name or equal",
    "delivery of materials", "provide materials", "hardware", "filters", "lamps",
  ],
  "furnish-install": [
    "furnish and install", "furnish & install", "provide and install", "furniture install",
    "modular", "workstations",
  ],
  heavy: [
    "cloud migration", "kubernetes", "zero-trust", "software development", "devsecops",
    "architecture implementation", "application refactor", "fedramp",
  ],
};

export function classifyDealShape(opp) {
  const hay = `${opp.title} ${opp.descriptionText || ""} ${opp.naicsCode || ""}`.toLowerCase();
  const scores = {};
  for (const [shape, words] of Object.entries(SHAPE_KEYWORDS)) {
    scores[shape] = words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0);
  }
  const naics = opp.naicsCode || "";
  if (naics.startsWith("238")) scores["trade-sub"] = (scores["trade-sub"] || 0) + 2;
  if (naics.startsWith("5617")) scores["trade-sub"] = (scores["trade-sub"] || 0) + 2;
  if (naics.startsWith("485") || naics.startsWith("484")) scores["light-ops"] = (scores["light-ops"] || 0) + 2;
  if (naics.startsWith("33") || naics.startsWith("32")) scores.supply = (scores.supply || 0) + 1;
  if (naics.startsWith("337")) scores["furnish-install"] = (scores["furnish-install"] || 0) + 2;
  if (naics.startsWith("5415")) scores.heavy = (scores.heavy || 0) + 2;

  let best = "unknown";
  let bestScore = 0;
  for (const [k, v] of Object.entries(scores)) {
    if (v > bestScore) {
      bestScore = v;
      best = k;
    }
  }
  // Hybrid if both materials + trade signals
  if ((scores.supply || 0) >= 2 && (scores["trade-sub"] || 0) >= 2) {
    best = "furnish-install";
    bestScore = Math.max(bestScore, 3);
  }
  if ((scores.supply || 0) >= 1 && (scores["trade-sub"] || 0) >= 1 && hay.includes("contractor shall furnish")) {
    best = best === "heavy" ? best : "hybrid";
  }

  const reasons = [];
  if (bestScore === 0) reasons.push("No strong delivery-shape signals — review PWS manually");
  else reasons.push(`Classified as ${best} (signal strength ${bestScore})`);
  if (opp.typeOfSetAside) reasons.push(`Set-aside: ${opp.typeOfSetAsideDescription || opp.typeOfSetAside}`);

  return {
    dealShape: bestScore === 0 ? "unknown" : best,
    dealShapeConfidence: Math.min(1, bestScore / 4),
    dealShapeReasons: reasons,
  };
}

function daysUntil(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((d - now) / 86400000);
}

export const SCORE_WEIGHTS = {
  deliveryFit: 0.25,
  capability: 0.15,
  eligibility: 0.15,
  economics: 0.20,
  practicality: 0.15,
  compliance: 0.10,
};

/** Parse rough contract value from description / fields (USD). */
export function estimateContractValue(opp) {
  if (opp.estimatedValue != null && Number.isFinite(Number(opp.estimatedValue))) {
    return { value: Number(opp.estimatedValue), source: "field", raw: String(opp.estimatedValue) };
  }
  const text = `${opp.title || ""} ${opp.descriptionText || ""}`;
  // $12M–$18M, $420k–$510k, $750,000, 180000-260000
  const patterns = [
    /\$\s*([\d.,]+)\s*([kmb])?\s*[–—-]\s*\$?\s*([\d.,]+)\s*([kmb])?/i,
    /estimated[^\n$.]{0,40}\$\s*([\d.,]+)\s*([kmb])?/i,
    /ceiling[^\n$.]{0,30}\$\s*([\d.,]+)\s*([kmb])?/i,
    /\$\s*([\d.,]+)\s*([kmb])\b/i,
    /\b([\d.,]+)\s*([kmb])\s*(?:usd|dollars)?\b/i,
  ];
  const mult = { k: 1e3, m: 1e6, b: 1e9 };
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    if (m[3] != null) {
      // range — use midpoint
      const a = parseFloat(String(m[1]).replace(/,/g, "")) * (mult[(m[2] || "").toLowerCase()] || 1);
      const b = parseFloat(String(m[3]).replace(/,/g, "")) * (mult[(m[4] || "").toLowerCase()] || 1);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        return { value: (a + b) / 2, source: "range", raw: m[0], low: Math.min(a, b), high: Math.max(a, b) };
      }
    }
    const n = parseFloat(String(m[1]).replace(/,/g, ""));
    const mu = mult[(m[2] || "").toLowerCase()] || 1;
    if (Number.isFinite(n)) return { value: n * mu, source: "point", raw: m[0] };
  }
  return { value: null, source: "unknown", raw: null };
}

function categoryScoreDelivery(shape, modes, reasons) {
  if (shape === "heavy") {
    reasons.push("Delivery: heavy/technical — poor fit (score 8)");
    return 8;
  }
  if (shape === "unknown") {
    reasons.push("Delivery: shape unclear (40)");
    return 40;
  }
  const hybridOk =
    shape === "hybrid" &&
    (modes.includes("supply") || modes.includes("trade-sub") || modes.includes("furnish-install"));
  if (modes.includes(shape) || hybridOk) {
    reasons.push(`Delivery: matches mode ${shape} (100)`);
    return 100;
  }
  if (!modes.length) {
    reasons.push("Delivery: set preferred modes in profile (50)");
    return 50;
  }
  reasons.push(`Delivery: ${shape} not in preferred modes (24)`);
  return 24;
}

function categoryScoreCapability(opp, profile, reasons) {
  const hay = `${opp.title} ${opp.descriptionText || ""}`.toLowerCase();
  const trades = profile.tradeCategories || [];
  const supplies = profile.supplyCategories || [];
  const tradeHits = trades.filter((t) => hay.includes(String(t).toLowerCase()));
  const supplyHits = supplies.filter((s) => hay.includes(String(s).toLowerCase().split(" ")[0]));
  if (!trades.length && !supplies.length) {
    reasons.push("Capability: no trade/supply tags in profile (40)");
    return 40;
  }
  if (!tradeHits.length && !supplyHits.length) {
    reasons.push("Capability: limited keyword overlap (25)");
    return 25;
  }
  const pts = Math.min(100, 40 + tradeHits.length * 20 + supplyHits.length * 15);
  reasons.push(
    `Capability: overlap ${[...tradeHits, ...supplyHits].slice(0, 4).join(", ")} (${pts})`,
  );
  return pts;
}

function categoryScoreEligibility(opp, profile, reasons) {
  const sa = (opp.typeOfSetAside || "").toUpperCase();
  const certs = (profile.certifications || []).filter((c) => c.status === "active").map((c) => c.type);
  if (!sa || sa === "NONE") {
    reasons.push("Eligibility: unrestricted / unspecified (70)");
    return 70;
  }
  if (sa === "SBA" || sa === "SBP") {
    reasons.push("Eligibility: small-business set-aside (92)");
    return 92;
  }
  if (sa === "WOSB" || sa === "EDWOSB") {
    if (certs.includes("WOSB") || certs.includes("EDWOSB")) {
      reasons.push("Eligibility: WOSB set-aside + active cert (100)");
      return 100;
    }
    reasons.push("Eligibility: WOSB set-aside without active cert (20)");
    return 20;
  }
  if (sa === "8A" || sa === "8AN") {
    if (certs.includes("8(a)")) {
      reasons.push("Eligibility: 8(a) + active cert (100)");
      return 100;
    }
    reasons.push("Eligibility: 8(a) without cert (15)");
    return 15;
  }
  reasons.push(`Eligibility: set-aside ${sa} (45)`);
  return 45;
}

/**
 * Economics: prefer SMB-scale deals you can finance and administer.
 * Default sweet spot ~$50k–$2M; penalize tiny noise and $10M+ enterprise.
 */
function categoryScoreEconomics(opp, profile, reasons) {
  const est = estimateContractValue(opp);
  const minV = Number(profile.minContractValue) || 25000;
  const maxV = Number(profile.maxContractValue) || 2000000;
  const idealLow = Number(profile.idealContractValueLow) || 75000;
  const idealHigh = Number(profile.idealContractValueHigh) || 750000;

  if (est.value == null) {
    reasons.push("Economics: no size signal in notice (55 — neutral)");
    return { score: 55, estimate: est };
  }

  const v = est.value;
  let score;
  if (v < minV * 0.5) {
    score = 15;
    reasons.push(`Economics: ~${fmtMoney(v)} too small vs min ${fmtMoney(minV)} (15)`);
  } else if (v < minV) {
    score = 40;
    reasons.push(`Economics: ~${fmtMoney(v)} below preferred min ${fmtMoney(minV)} (40)`);
  } else if (v >= idealLow && v <= idealHigh) {
    score = 100;
    reasons.push(`Economics: ~${fmtMoney(v)} in ideal band ${fmtMoney(idealLow)}–${fmtMoney(idealHigh)} (100)`);
  } else if (v <= maxV) {
    // between min and max but outside ideal — scale
    if (v < idealLow) {
      score = 70 + Math.round(25 * ((v - minV) / Math.max(1, idealLow - minV)));
    } else {
      score = 70 + Math.round(25 * ((maxV - v) / Math.max(1, maxV - idealHigh)));
    }
    score = Math.max(55, Math.min(95, score));
    reasons.push(`Economics: ~${fmtMoney(v)} acceptable within ${fmtMoney(minV)}–${fmtMoney(maxV)} (${score})`);
  } else if (v <= maxV * 3) {
    score = 35;
    reasons.push(`Economics: ~${fmtMoney(v)} above comfort max ${fmtMoney(maxV)} (35)`);
  } else {
    score = 10;
    reasons.push(`Economics: ~${fmtMoney(v)} enterprise-scale vs SMB model (10)`);
  }
  return { score, estimate: est };
}

function categoryScorePracticality(opp, profile, shape, reasons) {
  let setup = 40;
  if (shape === "light-ops" || shape === "trade-sub" || shape === "supply") setup = 100;
  else if (shape === "furnish-install" || shape === "hybrid") setup = 75;
  else if (shape === "heavy") setup = 15;

  const days = daysUntil(opp.responseDeadLine);
  let timing = 50;
  if (days == null) timing = 50;
  else if (days < 0) timing = 0;
  else if (days < 7) timing = 35;
  else if (days <= 45) timing = 100;
  else timing = 70;

  const st = (opp.state || "").toUpperCase();
  const preferred = (profile.preferredStates || []).map((s) => s.toUpperCase());
  let geo = 50;
  if (st && (preferred.includes(st) || (profile.state && profile.state.toUpperCase() === st))) geo = 100;
  else if (st) geo = 45;

  const score = Math.round(setup * 0.4 + timing * 0.35 + geo * 0.25);
  reasons.push(
    `Practicality: setup ${setup}, timing ${timing}, geo ${geo} → ${score}`,
  );
  return score;
}

function categoryScoreCompliance(opp, shape, reasons) {
  const compliance = assessCompliance(opp, shape, null);
  let score = 85;
  if (compliance.ostensibleSubRisk === "block" || compliance.losRisk === "block") {
    score = 25;
    reasons.push("Compliance: elevated LOS/ostensible risk (25)");
  } else if (compliance.nonmanufacturerRisk === "warn") {
    score = 55;
    reasons.push("Compliance: nonmanufacturer rule watch (55)");
  } else if (compliance.losRisk === "warn") {
    score = 70;
    reasons.push("Compliance: plan workshare for services set-aside (70)");
  } else {
    reasons.push("Compliance: no hard red flags (85)");
  }
  return { score, compliance };
}

function fmtMoney(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1e6) return `$${(n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(n % 1e3 === 0 ? 0 : 0)}k`;
  return `$${Math.round(n)}`;
}

export function modelScore(opp, profile, shapeInfo) {
  const reasons = [];
  const shape = shapeInfo?.dealShape || opp.dealShape || "unknown";
  const modes = profile.deliveryModes || [];
  const W = SCORE_WEIGHTS;

  const deliveryFit = categoryScoreDelivery(shape, modes, reasons);
  const capability = categoryScoreCapability(opp, profile, reasons);
  const eligibility = categoryScoreEligibility(opp, profile, reasons);
  const econ = categoryScoreEconomics(opp, profile, reasons);
  const practicality = categoryScorePracticality(opp, profile, shape, reasons);
  const comp = categoryScoreCompliance(opp, shape, reasons);

  const categories = {
    deliveryFit: { score: deliveryFit, weight: W.deliveryFit, label: "Delivery fit" },
    capability: { score: capability, weight: W.capability, label: "Capability overlap" },
    eligibility: { score: eligibility, weight: W.eligibility, label: "Eligibility" },
    economics: { score: econ.score, weight: W.economics, label: "Economics / size" },
    practicality: { score: practicality, weight: W.practicality, label: "Practicality" },
    compliance: { score: comp.score, weight: W.compliance, label: "Compliance" },
  };

  let weighted = 0;
  for (const c of Object.values(categories)) {
    weighted += c.score * c.weight;
  }
  const modelScore = Math.max(0, Math.min(100, Math.round(weighted)));

  reasons.unshift(
    `Weighted total ${modelScore}/100 (delivery ${Math.round(W.deliveryFit * 100)}%, capability ${Math.round(W.capability * 100)}%, eligibility ${Math.round(W.eligibility * 100)}%, economics ${Math.round(W.economics * 100)}%, practicality ${Math.round(W.practicality * 100)}%, compliance ${Math.round(W.compliance * 100)}%)`,
  );
  if (econ.estimate?.value != null) {
    reasons.push(`Estimated value ~${fmtMoney(econ.estimate.value)} (${econ.estimate.source})`);
  }

  return {
    modelScore,
    modelScoreReasons: reasons,
    compliance: comp.compliance,
    scoreCategories: categories,
    estimatedValue: econ.estimate,
  };
}

export function assessCompliance(opp, shape, breakdown) {
  const notes = [];
  let losRisk = "ok";
  let nonmanufacturerRisk = "na";
  let ostensibleSubRisk = "ok";

  const sa = (opp.typeOfSetAside || "").toUpperCase();
  const isSetAside = sa && sa !== "NONE" && sa !== "UNRESTRICTED";
  const serviceShapes = ["trade-sub", "light-ops", "hybrid", "furnish-install"];
  const supplyShapes = ["supply", "furnish-install", "hybrid"];

  if (isSetAside && serviceShapes.includes(shape)) {
    losRisk = "warn";
    notes.push("Services set-aside: plan workshare so limitations on subcontracting are met; keep PM/QC as prime.");
  }
  if (isSetAside && (shape === "supply" || (shape === "furnish-install" && (opp.descriptionText || "").toLowerCase().includes("furnish")))) {
    nonmanufacturerRisk = "warn";
    notes.push("Supply-oriented set-aside: verify nonmanufacturer rule before a pure reseller play.");
  }
  if (breakdown && breakdown.length) {
    const labor = breakdown.filter((l) => l.category === "labor");
    const subLabor = labor.filter((l) => l.owner === "sub" || l.owner === "hire");
    if (labor.length >= 2 && subLabor.length === labor.length) {
      ostensibleSubRisk = "warn";
      notes.push("All labor lines subbed/hired — ensure prime performs primary management and is not unusually reliant on one sub.");
    }
  }
  if (shape === "heavy") {
    notes.push("Heavy technical scope — outside light-prime thesis unless strongly teamed.");
  }
  if (!notes.length) notes.push("No automatic red flags from shape alone — still verify PWS and reps.");

  return { losRisk, nonmanufacturerRisk, ostensibleSubRisk, notes };
}

export function buildWorkBreakdown(opp, shape) {
  const lines = [];
  const push = (description, category, owner, tradeOrVendorHint) => {
    lines.push({
      id: `L${lines.length + 1}`,
      description,
      category,
      owner,
      tradeOrVendorHint: tradeOrVendorHint || "",
      estCost: "",
      notes: "",
    });
  };

  push("Program management, scheduling, COR interface, invoicing", "labor", "prime", "self");
  push("Quality control / inspections / punch list", "labor", "prime", "self");

  if (shape === "trade-sub" || shape === "hybrid" || shape === "furnish-install") {
    if (/floor|vct|carpet/i.test(opp.title + opp.descriptionText)) {
      push("Flooring removal, prep, installation labor", "labor", "sub", "flooring");
      push("Flooring materials (tile/carpet/adhesives)", "material", "buy", "flooring materials");
    }
    if (/paint|wall/i.test(opp.title + opp.descriptionText)) {
      push("Surface prep and painting labor", "labor", "sub", "painting");
      push("Paint, primer, supplies", "material", "buy", "paint & coatings");
    }
    if (/janitor|custodial|clean/i.test(opp.title + opp.descriptionText)) {
      push("Janitorial labor (daily/periodic)", "labor", "sub", "janitorial");
      push("Cleaning consumables and supplies", "material", "buy", "cleaning consumables");
    }
    if (/grounds|mow|snow|landscape/i.test(opp.title + opp.descriptionText)) {
      push("Grounds maintenance labor & equipment ops", "labor", "sub", "grounds");
    }
    if (/furniture|modular|workstation/i.test(opp.title + opp.descriptionText)) {
      push("Furniture delivery and install labor", "labor", "sub", "furniture install");
      push("Modular furniture product", "material", "buy", "furniture");
    }
  }
  if (shape === "supply") {
    push("Source, procure, and stage MRO/supply items", "labor", "prime", "self");
    push("Product cost (catalog items)", "material", "buy", "facilities MRO");
    push("Freight / delivery to government site", "other", "buy", "");
  }
  if (shape === "light-ops") {
    push("Driver labor", "labor", "hire", "courier / driver");
    push("Vehicle lease/own, fuel, insurance", "other", "buy", "");
  }
  if (shape === "heavy" || shape === "unknown") {
    push("Primary technical/performance labor (review — may be poor fit)", "labor", "sub", "");
  }

  // Ensure at least one performance line beyond PM
  if (lines.length <= 2) {
    push("Primary performance labor", "labor", "sub", "");
  }
  return lines;
}

export function computeMargin(sketch, profile) {
  const labor = num(sketch.laborCost);
  const material = num(sketch.materialCost);
  const other = num(sketch.otherCost);
  const totalCost = labor + material + other;
  const feePct = sketch.feePct != null && sketch.feePct !== "" ? num(sketch.feePct) : (profile.targetLaborMarginPct || 18);
  const fee = totalCost * (feePct / 100);
  const bidTarget = totalCost + fee;
  const walkAway = totalCost * (1 + Math.max(8, feePct - 6) / 100);
  const laborMarginPct = labor > 0 ? feePct : 0;
  const materialMarginPct = material > 0 ? (profile.targetMaterialMarginPct || 15) : 0;
  return {
    laborCost: labor,
    materialCost: material,
    otherCost: other,
    feeOrMargin: round2(fee),
    totalCost: round2(totalCost),
    bidTarget: round2(bidTarget),
    walkAway: round2(walkAway),
    laborMarginPct,
    materialMarginPct,
    feePct,
  };
}

function num(v) {
  const n = parseFloat(String(v).replace(/[,$]/g, ""));
  return Number.isFinite(n) ? n : 0;
}
function round2(n) {
  return Math.round(n * 100) / 100;
}

export function formatMoney(n) {
  if (n == null || n === "" || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

export function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function heuristicAnalysis(opp, profile, shapeInfo, scoreInfo) {
  const shape = shapeInfo.dealShape;
  const score = scoreInfo.modelScore;
  const goNoGo = score >= 65 ? "go" : score >= 45 ? "conditional" : "no-go";
  const pursueRecommendation =
    goNoGo === "go" ? "pursue" : goNoGo === "conditional" ? "review_then_decide" : "no_bid";
  const strengths = [];
  const gaps = [];
  if (["trade-sub", "light-ops", "supply", "furnish-install", "hybrid"].includes(shape)) {
    strengths.push(`Deal shape (${shape}) aligns with a light-prime / sub-vendor model`);
  }
  if ((profile.tradeCategories || []).some((t) => (opp.title + opp.descriptionText).toLowerCase().includes(t))) {
    strengths.push("Overlaps trades you marked in profile");
  }
  if (shape === "heavy") gaps.push("Scope looks heavy/technical — outside preferred delivery modes");
  if (scoreInfo.compliance?.nonmanufacturerRisk === "warn") {
    gaps.push("Supply set-aside may trigger nonmanufacturer rule constraints");
  }
  if (scoreInfo.compliance?.losRisk === "warn") {
    gaps.push("Plan documented prime workshare (PM/QC/admin) for limitations on subcontracting");
  }
  if (!(profile.companyName || "").trim()) gaps.push("Set company legal name on profile");

  const keyRequirements = [
    "Confirm set-aside eligibility and SAM reps",
    "Map PWS lines to prime / sub / buy",
    "Collect sub or vendor quotes before final price",
    "Verify wage determination / bonding / licenses if listed",
    "Keep proposal narrative focused on management and control",
  ];

  const fitSummary = `Model fit ${score}/100 for “${opp.title}” as a ${shape} opportunity. Recommendation: ${goNoGo.toUpperCase()}.`;

  return {
    noticeId: opp.noticeId,
    generatedAt: new Date().toISOString(),
    fitSummary,
    winProbability: score >= 70 ? "high" : score >= 50 ? "medium" : "low",
    strengths,
    gaps,
    goNoGo,
    pursueRecommendation,
    goNoGoRationale: fitSummary,
    keyRequirements,
    competitorsNotes: "Incumbent or local trade shops may price aggressively; win on responsiveness, QC, and reliable scheduling.",
    recommendedActions:
      pursueRecommendation === "pursue"
        ? [
            "Human: confirm Pursue on this opportunity",
            "Complete structure, quotes, and margin",
            "Run AI Proposal pipeline for draft volumes",
            "Human: review, edit, sign, and submit",
          ]
        : pursueRecommendation === "review_then_decide"
          ? [
              "Human: review gaps and cert/compliance flags before pursuing",
              "Only pursue if workshare and margin clear",
              "If pursuing, run AI Proposal after structure/margin",
            ]
          : [
              "Human: mark No-bid unless strategy overrides",
              "Do not invest proposal hours unless model changes",
            ],
    fullMarkdown: `# Analysis\n\n${fitSummary}\n\n## Strengths\n${strengths.map((s) => `- ${s}`).join("\n")}\n\n## Gaps\n${gaps.map((g) => `- ${g}`).join("\n")}`,
  };
}

export function heuristicBidPackage(opp, profile, analysis, breakdown) {
  const name = profile.companyName || "Your Company";
  const sol = opp.solicitationNumber || opp.noticeId;
  const owners = (breakdown || []).map((l) => `- [${l.owner}] ${l.description}`).join("\n");

  const coverLetter = `${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}

Contracting Officer
${opp.agency || "Agency"}

Subject: Proposal — ${opp.title} (${sol})

Dear Contracting Officer,

${name} is pleased to submit this proposal for ${sol}. We will manage performance end-to-end—scheduling, quality control, subcontractor oversight, and customer communication—while deploying qualified trade and supply partners for field execution.

We confirm active SAM registration and that all representations will be accurate as of submission.

Respectfully,
[Authorized signer]
${name}
`;

  const technicalApproach = `## Understanding
We read this as a ${analysis.goNoGo === "no-go" ? "challenging" : "well-scoped"} requirement suited to disciplined program management and vetted execution partners.

## Approach
1. Kickoff and baseline schedule within 10 business days of award.
2. Issue subcontractor/vendor work orders aligned to the PWS.
3. On-site QC checkpoints and photo/log documentation.
4. Single point of contact for the COR; weekly status until steady state.

## Work structure (internal draft)
${owners || "- (complete breakdown in BidForge)"}

## Staffing
Prime retains PM and QC. Performance labor is provided through qualified subcontractors or hired personnel under our direction.
`;

  const fullMarkdown = `# Bid Package Draft — ${opp.title}\n\n> Internal draft only. Review before any Government submission.\n\n## Cover letter\n\n${coverLetter}\n\n## Technical approach\n\n${technicalApproach}\n\n## Analysis\n\n${analysis.fullMarkdown}\n`;

  return {
    noticeId: opp.noticeId,
    generatedAt: new Date().toISOString(),
    coverLetter,
    executiveSummary: `${name} proposes managed delivery of “${opp.title}” with prime control of schedule, quality, and customer interface, and execution via subcontractors/vendors as mapped in the work breakdown.`,
    winThemes: [
      "Single accountable prime for the COR",
      "Vetted trades and supply sources",
      "Documented QC and schedule discipline",
      "Compliant workshare and transparent communication",
      "Pricing that sustains performance",
    ],
    technicalApproach,
    pastPerformanceNarrative: profile.pastPerformance || "[Add past performance under the proposing entity.]",
    managementApproach: "PM owns schedule and subs; weekly COR touchpoint; issue log with owners and due dates.",
    pricingStrategy: "Build from sub/vendor quotes + prime PM/QC hours + target margin; set walk-away before submitting.",
    complianceChecklist: [
      { item: "SAM / reps current", status: "needs_info", notes: "Verify before submit" },
      { item: "Workshare / LOS plan", status: "needs_info", notes: "Align to breakdown" },
      { item: "Nonmanufacturer rule (if supply set-aside)", status: "needs_info", notes: "Confirm applicability" },
      { item: "Wage determination / bonding", status: "needs_info", notes: "Read full solicitation" },
    ],
    risksAndMitigations: "**Sub capacity** — backup vendors per trade.\n\n**Material lead time** — order early; alternates per brand-name-or-equal.\n\n**Cash lag** — stage capital for first payroll/materials.",
    questionsToAsk: [
      "Is a site visit mandatory or recommended?",
      "Are materials government-furnished or contractor-furnished?",
      "What are page limits and submission portal requirements?",
      "Is there an incumbent?",
    ],
    fullMarkdown,
  };
}

export function enrichOpportunity(opp, profile) {
  const shapeInfo = classifyDealShape(opp);
  const scored = modelScore(opp, profile, shapeInfo);
  return {
    ...opp,
    ...shapeInfo,
    modelScore: scored.modelScore,
    modelScoreReasons: scored.modelScoreReasons,
    compliance: scored.compliance,
    scoreCategories: scored.scoreCategories,
    estimatedValue: scored.estimatedValue,
  };
}

export { daysUntil };

/** Active certification types from profile */
export function activeCertTypes(profile) {
  return (profile.certifications || [])
    .filter((c) => c.status === "active")
    .map((c) => c.type);
}

/** Whether profile certifications allow pursuing this set-aside */
export function certAllowsSetAside(opp, profile) {
  const sa = (opp.typeOfSetAside || "").toUpperCase();
  if (!sa || sa === "NONE" || sa === "UNRESTRICTED" || sa === "SBA" || sa === "SBP") return true;
  const active = activeCertTypes(profile);
  if (sa === "WOSB" || sa === "EDWOSB") {
    return active.includes("WOSB") || active.includes("EDWOSB");
  }
  if (sa === "8A" || sa === "8AN") return active.includes("8(a)");
  if (sa === "HZC" || sa === "HUBZONE") return active.includes("HUBZone");
  if (sa === "SDVOSBC" || sa === "SDVOSB") return active.includes("SDVOSB");
  return true;
}

/** Roll up breakdown est costs + optional quotes into margin sketch defaults */
export function marginFromBreakdownAndQuotes(breakdown, quotes, profile) {
  const q = quotes || {};
  let labor = 0;
  let material = 0;
  let other = 0;
  for (const line of breakdown || []) {
    const quoted = num(q[line.id]);
    const est = num(line.estCost);
    const val = quoted || est;
    if (line.category === "labor") labor += val;
    else if (line.category === "material") material += val;
    else other += val;
  }
  // Add default PM if prime labor lines are zero-ish
  const pmHours = num(profile.defaultPmHours) || 0;
  const pmRate = num(profile.defaultPmRate) || 0;
  if (pmHours && pmRate) labor += pmHours * pmRate * 0.25; // soft default portion
  return computeMargin(
    {
      laborCost: labor,
      materialCost: material,
      otherCost: other,
      feePct: profile.targetLaborMarginPct || 18,
    },
    profile,
  );
}
