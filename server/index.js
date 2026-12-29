/**
 * BidForge local server: static SPA + SAM.gov Opportunities proxy.
 * API key stays server-side (never sent to the browser).
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const APP_DIR = path.join(ROOT, "app");

loadEnv(path.join(ROOT, ".env"));

const PORT = Number(process.env.PORT || 8080);
const SAM_DESC_LIMIT = Math.min(30, Math.max(0, Number(process.env.SAM_DESC_LIMIT || 12)));
const SAM_POSTED_DAYS = Math.min(365, Math.max(1, Number(process.env.SAM_POSTED_DAYS || 30)));

const SAM_SEARCH = "https://api.sam.gov/opportunities/v2/search";
const SAM_DESC = "https://api.sam.gov/prod/opportunities/v1/noticedesc";

const DESC_TTL_MS = 1000 * 60 * 60; // 1 hour

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".map": "application/json",
};

const NOTICE_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;
const STATE_RE = /^[A-Za-z]{2}$/;
const NAICS_RE = /^\d{2,6}$/;
const PSC_RE = /^[A-Za-z0-9]{1,8}$/;
const SET_ASIDE_RE = /^[A-Za-z0-9]{1,16}$/;
const PTYPE_RE = /^[a-z](?:,[a-z])*$/i;
const CONTROL_RE = /[\u0000-\u001F\u007F]/;

function loadEnv(file) {
  try {
    if (!fs.existsSync(file)) return;
    const text = fs.readFileSync(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] == null || process.env[key] === "") {
        process.env[key] = val;
      }
    }
  } catch {
    /* ignore */
  }
}

function sendJson(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(raw);
}

function sendText(res, status, text, type = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(text);
}

function mmddyyyy(d) {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

function postedWindow(days) {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - days);
  return { postedFrom: mmddyyyy(from), postedTo: mmddyyyy(to) };
}

function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<\/h[1-6]>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function placeState(opp) {
  return (
    opp.placeOfPerformance?.state?.code ||
    opp.placeOfPerformance?.city?.state?.code ||
    opp.officeAddress?.state ||
    ""
  );
}

function placeCity(opp) {
  return (
    opp.placeOfPerformance?.city?.name ||
    opp.officeAddress?.city ||
    ""
  );
}

function mapOpportunity(raw, descriptionText = "") {
  const agency =
    raw.fullParentPathName ||
    [raw.department, raw.subTier, raw.office].filter(Boolean).join(".") ||
    "";

  return {
    noticeId: raw.noticeId,
    title: (raw.title || "").trim(),
    solicitationNumber: (raw.solicitationNumber || "").trim(),
    agency,
    type: raw.type || raw.baseType || "Notice",
    typeOfSetAside: raw.typeOfSetAside || raw.setAsideCode || "",
    typeOfSetAsideDescription:
      raw.typeOfSetAsideDescription || raw.setAside || "",
    responseDeadLine: raw.responseDeadLine || raw.reponseDeadLine || null,
    postedDate: raw.postedDate || null,
    naicsCode: raw.naicsCode || "",
    classificationCode: raw.classificationCode || "",
    state: placeState(raw),
    city: placeCity(raw),
    descriptionText: descriptionText || "",
    descriptionUrl:
      typeof raw.description === "string" && raw.description.startsWith("http")
        ? raw.description
        : null,
    resourceLinks: Array.isArray(raw.resourceLinks) ? raw.resourceLinks : [],
    pointOfContact: Array.isArray(raw.pointOfContact) ? raw.pointOfContact : [],
    uiLink: raw.uiLink || null,
    active: raw.active,
    source: "sam",
  };
}

function redactSecret(value, secret) {
  const text = String(value ?? "");
  if (!secret) return text;
  return text.split(secret).join("[redacted]");
}

function parseBoundedInt(raw, { min, max, name }) {
  if (raw == null || raw === "") return { ok: true, value: undefined };
  if (!/^-?\d+$/.test(String(raw).trim())) {
    return { ok: false, error: `${name} must be an integer` };
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    return { ok: false, error: `${name} must be an integer from ${min} to ${max}` };
  }
  return { ok: true, value: n };
}

function optionalText(raw, { max, name, pattern }) {
  if (raw == null || raw === "") return { ok: true, value: undefined };
  const value = String(raw).trim();
  if (!value) return { ok: true, value: undefined };
  if (value.length > max) return { ok: false, error: `${name} is too long` };
  if (CONTROL_RE.test(value)) return { ok: false, error: `${name} contains invalid characters` };
  if (pattern && !pattern.test(value)) return { ok: false, error: `${name} is invalid` };
  return { ok: true, value };
}

/**
 * Validate and normalize SAM search query params.
 * Omitted fields keep server defaults. Invalid values are rejected with 400.
 */
export function validateSearchParams(raw = {}) {
  const errors = [];
  const params = {};

  const title = optionalText(raw.title, { max: 200, name: "title" });
  if (!title.ok) errors.push(title.error);
  else if (title.value) params.title = title.value;

  const state = optionalText(raw.state, { max: 2, name: "state", pattern: STATE_RE });
  if (!state.ok) errors.push(state.error);
  else if (state.value) params.state = state.value.toUpperCase();

  const ncode = optionalText(raw.ncode, { max: 6, name: "ncode", pattern: NAICS_RE });
  if (!ncode.ok) errors.push(ncode.error);
  else if (ncode.value) params.ncode = ncode.value;

  const ccode = optionalText(raw.ccode, { max: 8, name: "ccode", pattern: PSC_RE });
  if (!ccode.ok) errors.push(ccode.error);
  else if (ccode.value) params.ccode = ccode.value.toUpperCase();

  const typeOfSetAside = optionalText(raw.typeOfSetAside, {
    max: 16,
    name: "typeOfSetAside",
    pattern: SET_ASIDE_RE,
  });
  if (!typeOfSetAside.ok) errors.push(typeOfSetAside.error);
  else if (typeOfSetAside.value) params.typeOfSetAside = typeOfSetAside.value;

  const solnum = optionalText(raw.solnum, { max: 64, name: "solnum" });
  if (!solnum.ok) errors.push(solnum.error);
  else if (solnum.value) params.solnum = solnum.value;

  const noticeid = optionalText(raw.noticeid, { max: 128, name: "noticeid", pattern: NOTICE_ID_RE });
  if (!noticeid.ok) errors.push(noticeid.error);
  else if (noticeid.value) params.noticeid = noticeid.value;

  const organizationName = optionalText(raw.organizationName, { max: 200, name: "organizationName" });
  if (!organizationName.ok) errors.push(organizationName.error);
  else if (organizationName.value) params.organizationName = organizationName.value;

  const ptype = optionalText(raw.ptype, { max: 32, name: "ptype", pattern: PTYPE_RE });
  if (!ptype.ok) errors.push(ptype.error);
  else if (ptype.value) params.ptype = ptype.value.toLowerCase();

  const postedDays = parseBoundedInt(raw.postedDays, { min: 1, max: 365, name: "postedDays" });
  if (!postedDays.ok) errors.push(postedDays.error);
  else if (postedDays.value != null) params.postedDays = postedDays.value;

  const limit = parseBoundedInt(raw.limit, { min: 1, max: 100, name: "limit" });
  if (!limit.ok) errors.push(limit.error);
  else if (limit.value != null) params.limit = limit.value;

  const offset = parseBoundedInt(raw.offset, { min: 0, max: 10000, name: "offset" });
  if (!offset.ok) errors.push(offset.error);
  else if (offset.value != null) params.offset = offset.value;

  const descLimit = parseBoundedInt(raw.descLimit, { min: 0, max: 30, name: "descLimit" });
  if (!descLimit.ok) errors.push(descLimit.error);
  else if (descLimit.value != null) params.descLimit = descLimit.value;

  if (raw.includeDescriptions != null && raw.includeDescriptions !== "") {
    const flag = String(raw.includeDescriptions).trim().toLowerCase();
    if (!["0", "1", "true", "false"].includes(flag)) {
      errors.push("includeDescriptions must be 0, 1, true, or false");
    } else {
      params.includeDescriptions = flag;
    }
  }

  if (raw.postedFrom) {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(String(raw.postedFrom))) {
      errors.push("postedFrom must be MM/DD/YYYY");
    } else {
      params.postedFrom = String(raw.postedFrom);
    }
  }
  if (raw.postedTo) {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(String(raw.postedTo))) {
      errors.push("postedTo must be MM/DD/YYYY");
    } else {
      params.postedTo = String(raw.postedTo);
    }
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, params };
}

export function validateNoticeId(raw) {
  let noticeId;
  try {
    noticeId = decodeURIComponent(String(raw || ""));
  } catch {
    return { ok: false, error: "noticeId is invalid" };
  }
  noticeId = noticeId.trim();
  if (!noticeId) return { ok: false, error: "noticeId is required" };
  if (!NOTICE_ID_RE.test(noticeId)) return { ok: false, error: "noticeId is invalid" };
  return { ok: true, noticeId };
}

/**
 * Resolve a URL path to a file under appDir. Returns null for traversal or decode errors.
 */
export function safeAppPath(urlPath, appDir = APP_DIR) {
  let rel;
  try {
    rel = decodeURIComponent(String(urlPath || "/").split("?")[0]);
  } catch {
    return null;
  }
  if (!rel || rel.includes("\0")) return null;
  if (rel === "/" || rel === "") rel = "/index.html";

  const stripped = rel.replace(/^\/+/, "");
  if (!stripped || stripped.includes("\0")) return null;

  const root = path.resolve(appDir);
  const resolved = path.resolve(root, stripped);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

export function createBidForgeServer(options = {}) {
  const appDir = options.appDir || APP_DIR;
  const fetchImpl = options.fetchImpl || globalThis.fetch.bind(globalThis);
  const now = options.now || Date.now;
  const descTtlMs = options.descTtlMs ?? DESC_TTL_MS;
  const descLimitDefault = options.descLimit ?? SAM_DESC_LIMIT;
  const postedDaysDefault = options.postedDays ?? SAM_POSTED_DAYS;
  const getApiKey = () =>
    options.samApiKey !== undefined ? String(options.samApiKey || "") : process.env.SAM_API_KEY || "";

  /** @type {Map<string, { text: string, at: number }>} */
  const descCache = new Map();

  async function fetchSamSearch(params) {
    const apiKey = getApiKey();
    if (!apiKey) {
      const err = new Error(
        "SAM_API_KEY is not set. Copy .env.example to .env and add your public API key.",
      );
      err.status = 503;
      throw err;
    }

    const days = Number(params.postedDays) || postedDaysDefault;
    const window = postedWindow(days);
    const qs = new URLSearchParams();
    qs.set("api_key", apiKey);
    qs.set("postedFrom", params.postedFrom || window.postedFrom);
    qs.set("postedTo", params.postedTo || window.postedTo);
    qs.set("limit", String(params.limit || 25));
    qs.set("offset", String(params.offset || 0));

    const ptypes = (params.ptype || "o,k").split(",").map((s) => s.trim()).filter(Boolean);
    for (const p of ptypes) qs.append("ptype", p);

    if (params.title) qs.set("title", params.title);
    if (params.state) qs.set("state", params.state);
    if (params.ncode) qs.set("ncode", params.ncode);
    if (params.ccode) qs.set("ccode", params.ccode);
    if (params.typeOfSetAside) qs.set("typeOfSetAside", params.typeOfSetAside);
    if (params.solnum) qs.set("solnum", params.solnum);
    if (params.noticeid) qs.set("noticeid", params.noticeid);
    if (params.organizationName) qs.set("organizationName", params.organizationName);

    const url = `${SAM_SEARCH}?${qs.toString()}`;
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json" },
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      const err = new Error(
        redactSecret(`SAM.gov returned non-JSON (${res.status}): ${text.slice(0, 200)}`, apiKey),
      );
      err.status = res.status || 502;
      throw err;
    }
    if (!res.ok) {
      const msg =
        data?.errorMessage ||
        data?.message ||
        data?.error ||
        text.slice(0, 300) ||
        `SAM.gov HTTP ${res.status}`;
      const err = new Error(redactSecret(String(msg), apiKey));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function fetchDescription(noticeId) {
    if (!noticeId) return "";
    const cached = descCache.get(noticeId);
    if (cached && now() - cached.at < descTtlMs) return cached.text;

    const apiKey = getApiKey();
    if (!apiKey) return "";

    const url = `${SAM_DESC}?noticeid=${encodeURIComponent(noticeId)}&api_key=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      const t = await res.text();
      console.warn(`[sam] description ${noticeId} → ${res.status}: ${redactSecret(t.slice(0, 120), apiKey)}`);
      return "";
    }
    const data = await res.json();
    const plain = stripHtml(data?.description || "");
    descCache.set(noticeId, { text: plain, at: now() });
    return plain;
  }

  async function mapWithDescriptions(rawList, includeDescriptions, descLimit) {
    const limit = includeDescriptions ? Math.min(descLimit, rawList.length) : 0;
    const out = [];

    for (let i = 0; i < rawList.length; i++) {
      const raw = rawList[i];
      let text = "";
      if (i < limit && raw.noticeId) {
        try {
          text = await fetchDescription(raw.noticeId);
        } catch (e) {
          console.warn(`[sam] desc fail ${raw.noticeId}:`, e.message);
        }
      }
      out.push(mapOpportunity(raw, text));
    }
    return out;
  }

  async function handleApi(req, res, url) {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }

    if (req.method !== "GET") {
      sendJson(res, 405, { error: "Method not allowed" });
      return;
    }

    if (url.pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        samKeyConfigured: Boolean(getApiKey()),
        descLimit: descLimitDefault,
        postedDaysDefault,
      });
      return;
    }

    if (url.pathname === "/api/sam/search") {
      try {
        const rawParams = Object.fromEntries(url.searchParams.entries());
        const checked = validateSearchParams(rawParams);
        if (!checked.ok) {
          sendJson(res, 400, { error: checked.errors.join("; "), opportunities: [] });
          return;
        }
        const params = checked.params;
        const includeDescriptions =
          params.includeDescriptions !== "0" && params.includeDescriptions !== "false";
        const descLimit = params.descLimit != null ? params.descLimit : descLimitDefault;

        const data = await fetchSamSearch(params);
        const raw = Array.isArray(data.opportunitiesData) ? data.opportunitiesData : [];
        const opportunities = await mapWithDescriptions(raw, includeDescriptions, descLimit);

        sendJson(res, 200, {
          totalRecords: data.totalRecords ?? opportunities.length,
          limit: data.limit,
          offset: data.offset,
          opportunities,
          meta: {
            source: "sam",
            includeDescriptions,
            descriptionsFetched: opportunities.filter((o) => o.descriptionText).length,
            postedFrom: params.postedFrom || postedWindow(Number(params.postedDays) || postedDaysDefault).postedFrom,
            postedTo: params.postedTo || postedWindow(Number(params.postedDays) || postedDaysDefault).postedTo,
          },
        });
      } catch (e) {
        console.error("[sam/search]", redactSecret(e.message, getApiKey()));
        sendJson(res, e.status || 502, {
          error: redactSecret(e.message || "SAM search failed", getApiKey()),
          opportunities: [],
        });
      }
      return;
    }

    const descMatch = url.pathname.match(/^\/api\/sam\/description\/([^/]+)$/);
    if (descMatch) {
      try {
        const checked = validateNoticeId(descMatch[1]);
        if (!checked.ok) {
          sendJson(res, 400, { error: checked.error });
          return;
        }
        const text = await fetchDescription(checked.noticeId);
        sendJson(res, 200, { noticeId: checked.noticeId, descriptionText: text });
      } catch (e) {
        sendJson(res, e.status || 502, {
          error: redactSecret(e.message || "Description fetch failed", getApiKey()),
        });
      }
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  }

  function serveStatic(req, res, url) {
    const filePath = safeAppPath(url.pathname, appDir);
    if (!filePath) {
      sendText(res, 403, "Forbidden");
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        if (url.pathname !== "/" && !path.extname(url.pathname)) {
          const index = path.join(appDir, "index.html");
          fs.readFile(index, (err2, html) => {
            if (err2) sendText(res, 404, "Not found");
            else sendText(res, 200, html, "text/html; charset=utf-8");
          });
          return;
        }
        sendText(res, 404, "Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      sendText(res, 200, data, MIME[ext] || "application/octet-stream");
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || `127.0.0.1:${PORT}`;
      const url = new URL(req.url || "/", `http://${host}`);

      if (url.pathname.startsWith("/api/")) {
        await handleApi(req, res, url);
        return;
      }
      serveStatic(req, res, url);
    } catch (e) {
      console.error(e);
      sendJson(res, 500, { error: "Internal server error" });
    }
  });

  server.descCache = descCache;
  return server;
}

export function startServer({ port = PORT } = {}) {
  const server = createBidForgeServer();
  server.listen(port, () => {
    const apiKey = process.env.SAM_API_KEY || "";
    console.log(`BidForge → http://127.0.0.1:${port}`);
    console.log(
      apiKey
        ? `SAM.gov proxy ready (desc limit ${SAM_DESC_LIMIT}, posted window ${SAM_POSTED_DAYS}d)`
        : "WARNING: SAM_API_KEY missing — live search will return 503. Copy .env.example → .env",
    );
  });
  return server;
}

const entryHref = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (entryHref === import.meta.url) {
  startServer();
}
