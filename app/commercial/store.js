/** Isolated localStorage for Commercial Bid Desk so federal bidforge-v4 stays untouched. */

const KEY = "bidforge-commercial-v1";

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function save(state) {
  localStorage.setItem(
    KEY,
    JSON.stringify({
      jobs: state.jobs,
      activeJobId: state.activeJobId,
      tab: state.tab,
    }),
  );
}

export function createCommercialStore(onChange) {
  const saved = load();
  const state = {
    jobs: saved?.jobs || {},
    activeJobId: saved?.activeJobId || null,
    tab: saved?.tab || "input",
  };

  const api = {
    get() {
      return state;
    },
    persist() {
      save(state);
    },
    setTab(tab) {
      state.tab = tab;
      api.persist();
      onChange();
    },
    upsertJob(job) {
      const id = job.id || `job-${Date.now()}`;
      state.jobs[id] = { ...job, id, updatedAt: new Date().toISOString() };
      state.activeJobId = id;
      api.persist();
      onChange();
      return id;
    },
    setActiveJob(id) {
      state.activeJobId = id;
      api.persist();
      onChange();
    },
    getActiveJob() {
      return state.activeJobId ? state.jobs[state.activeJobId] || null : null;
    },
  };
  return api;
}

export { KEY as COMMERCIAL_STORE_KEY };
