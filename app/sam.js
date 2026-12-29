/**
 * Client-side SAM.gov search via local BidForge proxy.
 * Never call SAM.gov directly from the browser (CORS + key exposure).
 */

const API_BASE = ""; // same origin when served by server/index.js

/**
 * @param {object} filters
 * @param {string} [filters.keywords]
 * @param {string} [filters.state]
 * @param {string} [filters.ncode]
 * @param {string} [filters.typeOfSetAside]
 * @param {number} [filters.limit]
 * @param {number} [filters.postedDays]
 * @param {boolean} [filters.includeDescriptions]
 * @param {string} [filters.ptype]
 */
export async function searchSam(filters = {}) {
  const qs = new URLSearchParams();
  const title = (filters.keywords || "").trim();
  if (title) qs.set("title", title);
  if (filters.state) qs.set("state", filters.state);
  if (filters.ncode) qs.set("ncode", filters.ncode);
  if (filters.ccode) qs.set("ccode", filters.ccode);
  if (filters.typeOfSetAside) qs.set("typeOfSetAside", filters.typeOfSetAside);
  if (filters.limit) qs.set("limit", String(filters.limit));
  if (filters.postedDays) qs.set("postedDays", String(filters.postedDays));
  if (filters.ptype) qs.set("ptype", filters.ptype);
  if (filters.includeDescriptions === false) qs.set("includeDescriptions", "0");
  if (filters.descLimit != null) qs.set("descLimit", String(filters.descLimit));

  const res = await fetch(`${API_BASE}/api/sam/search?${qs.toString()}`, {
    headers: { Accept: "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `SAM proxy HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return {
    opportunities: Array.isArray(data.opportunities) ? data.opportunities : [],
    totalRecords: data.totalRecords ?? 0,
    meta: data.meta || { source: "sam" },
  };
}

/** Lazy-load full notice description for scoring / proposal shred. */
export async function fetchSamDescription(noticeId) {
  if (!noticeId) return "";
  const res = await fetch(
    `${API_BASE}/api/sam/description/${encodeURIComponent(noticeId)}`,
    { headers: { Accept: "application/json" } },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Description HTTP ${res.status}`);
  return data.descriptionText || "";
}

export async function checkSamHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return { ok: false, samKeyConfigured: false, viaProxy: false };
    const data = await res.json();
    return { ...data, viaProxy: true };
  } catch {
    return { ok: false, samKeyConfigured: false, viaProxy: false };
  }
}
