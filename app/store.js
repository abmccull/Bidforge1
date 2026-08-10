import { TRADE_OPTIONS, SUPPLY_OPTIONS } from "./data.js";
import { sampleLibrary } from "./library.js";

const KEY = "bidforge-v4";

const defaultProfile = {
  companyName: "",
  state: "UT",
  preferredStates: ["UT", "CO", "AZ"],
  isSmallBusiness: true,
  setAsides: ["SBA"],
  naicsCodes: ["238330", "238320", "561720", "561730", "337214", "332510"],
  capabilities: "Program management for facilities trades, flooring and paint packages, janitorial oversight, light logistics, and facilities supply coordination.",
  pastPerformance: "Commercial and regional facilities work; expand with proposing-entity references.",
  differentiators: "Reliable sub/vendor bench, tight QC, fast mobilizations on simple scopes.",
  keywords: "flooring, painting, janitorial, grounds, facilities, MRO",
  deliveryModes: ["trade-sub", "light-ops", "supply", "furnish-install", "hybrid"],
  tradeCategories: ["flooring", "painting", "janitorial", "grounds", "furniture install"],
  supplyCategories: ["facilities MRO", "flooring materials", "paint & coatings", "cleaning consumables"],
  maxSetupCapital: 25000,
  minContractValue: 25000,
  maxContractValue: 2000000,
  idealContractValueLow: 75000,
  idealContractValueHigh: 750000,
  targetLaborMarginPct: 18,
  targetMaterialMarginPct: 15,
  selfPerformRoles: ["PM", "QC", "scheduling", "billing", "COR interface"],
  certifications: [
    { type: "Small Business", status: "active" },
    { type: "WOSB", status: "planned" },
    { type: "EDWOSB", status: "none" },
    { type: "8(a)", status: "none" },
  ],
  // SAM API key is server-only (.env → SAM_API_KEY). Never store it in profile/localStorage.
  defaultPmHours: 40,
  defaultPmRate: 85,
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
    for (const k of ["bidforge-v3", "bidforge-v2"]) {
      const prev = localStorage.getItem(k);
      if (prev) return JSON.parse(prev);
    }
    return null;
  } catch {
    return null;
  }
}

function save(state) {
  localStorage.setItem(KEY, JSON.stringify({
    profile: state.profile,
    savedIds: state.savedIds,
    stages: state.stages,
    breakdowns: state.breakdowns,
    margins: state.margins,
    analyses: state.analyses,
    packages: state.packages,
    bench: state.bench,
    admin: state.admin,
    quotes: state.quotes,
    complianceChecks: state.complianceChecks,
    library: state.library,
    proposals: state.proposals,
    solicitationTexts: state.solicitationTexts,
    searchSource: state.searchSource,
  }));
}

export function createStore(onChange) {
  const saved = load();
  const state = {
    profile: { ...defaultProfile, ...(saved?.profile || {}) },
    savedIds: saved?.savedIds || [],
    stages: saved?.stages || {},
    breakdowns: saved?.breakdowns || {},
    margins: saved?.margins || {},
    analyses: saved?.analyses || {},
    packages: saved?.packages || {},
    bench: saved?.bench || [
      { id: "b1", name: "Regional Flooring Partners", kind: "sub", trades: ["flooring"], states: ["UT", "CO"], notes: "Preferred floor crew", laborRate: 55, materialMarkupPct: 12 },
      { id: "b2", name: "Wasatch Paint Co", kind: "sub", trades: ["painting"], states: ["UT"], notes: "", laborRate: 48, materialMarkupPct: 10 },
      { id: "b3", name: "Mountain MRO Supply", kind: "vendor", trades: ["facilities MRO"], states: ["UT", "CO", "AZ"], notes: "Drop-ship capable", laborRate: 0, materialMarkupPct: 18 },
    ],
    admin: saved?.admin || {},
    quotes: saved?.quotes || {},
    complianceChecks: saved?.complianceChecks || {},
    library: saved?.library || sampleLibrary(),
    proposals: saved?.proposals || {},
    solicitationTexts: saved?.solicitationTexts || {},
    results: [],
    /** @type {Record<string, object>} noticeId → last enriched opportunity (demo + SAM) */
    oppCache: {},
    route: "home",
    selectedId: null,
    tab: "overview",
    searchMeta: { source: "demo", message: "", loading: false, error: "" },
    searchSource: saved?.searchSource === "demo" ? "demo" : "sam",
  };

  const certTypes = ["Small Business", "WOSB", "EDWOSB", "8(a)", "HUBZone", "SDVOSB"];
  const existing = new Map((state.profile.certifications || []).map((c) => [c.type, c]));
  state.profile.certifications = certTypes.map(
    (type) => existing.get(type) || { type, status: type === "Small Business" ? "active" : "none" },
  );

  const api = {
    get() { return state; },
    persist() { save(state); },
    setProfile(patch) { state.profile = { ...state.profile, ...patch }; api.persist(); onChange(); },
    setResults(list, meta = {}) {
      state.results = list;
      for (const o of list) {
        if (o?.noticeId) state.oppCache[o.noticeId] = o;
      }
      state.searchMeta = {
        source: meta.source || state.searchMeta.source || "demo",
        message: meta.message || "",
        loading: Boolean(meta.loading),
        error: meta.error || "",
        totalRecords: meta.totalRecords,
      };
      onChange();
    },
    setSearchSource(source) {
      state.searchSource = source === "demo" ? "demo" : "sam";
      api.persist();
      onChange();
    },
    setSearchMeta(meta = {}) {
      state.searchMeta = { ...state.searchMeta, ...meta };
      onChange();
    },
    cacheOpportunity(opp) {
      if (opp?.noticeId) {
        state.oppCache[opp.noticeId] = opp;
        // keep results in sync if present
        const i = state.results.findIndex((r) => r.noticeId === opp.noticeId);
        if (i >= 0) state.results[i] = opp;
      }
      onChange();
    },
    getCachedOpp(id) {
      return state.oppCache[id] || state.results.find((o) => o.noticeId === id) || null;
    },
    navigate(route, selectedId = null) {
      state.route = route;
      state.selectedId = selectedId;
      if (route === "opportunity") state.tab = "overview";
      onChange();
    },
    setTab(tab) { state.tab = tab; onChange(); },
    toggleSaved(id) {
      if (state.savedIds.includes(id)) state.savedIds = state.savedIds.filter((x) => x !== id);
      else {
        state.savedIds = [...state.savedIds, id];
        if (!state.stages[id]) state.stages[id] = "graded";
      }
      api.persist(); onChange();
    },
    setStage(id, stage) {
      state.stages[id] = stage;
      if (!state.savedIds.includes(id)) state.savedIds = [...state.savedIds, id];
      if ((stage === "awarded" || stage === "admin") && !state.admin[id]) {
        state.admin[id] = {
          contractValue: state.margins[id]?.bidTarget || 0,
          costs: [], invoices: [], notes: "",
          kickoffDone: false, subPosIssued: false, firstInvoiceSent: false,
        };
      }
      api.persist(); onChange();
    },
    setBreakdown(id, lines) { state.breakdowns[id] = lines; api.persist(); onChange(); },
    setMargin(id, margin) { state.margins[id] = margin; api.persist(); onChange(); },
    setAnalysis(id, a) { state.analyses[id] = a; api.persist(); onChange(); },
    setPackage(id, p) { state.packages[id] = p; api.persist(); onChange(); },
    setBench(list) { state.bench = list; api.persist(); onChange(); },
    setAdmin(id, data) { state.admin[id] = { ...(state.admin[id] || {}), ...data }; api.persist(); onChange(); },
    setQuotes(id, quotes) { state.quotes[id] = quotes; api.persist(); onChange(); },
    setComplianceChecks(id, checks) { state.complianceChecks[id] = checks; api.persist(); onChange(); },
    setLibrary(lib) { state.library = lib; api.persist(); onChange(); },
    setProposal(id, data) { state.proposals[id] = data; api.persist(); onChange(); },
    setSolicitationText(id, text) { state.solicitationTexts[id] = text; api.persist(); onChange(); },
  };
  return api;
}

export { defaultProfile, TRADE_OPTIONS, SUPPLY_OPTIONS };
