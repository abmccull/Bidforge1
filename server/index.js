/**
 * BidForge local server: static SPA + SAM.gov Opportunities proxy.
 * API key stays server-side (never sent to the browser).
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const APP_DIR = path.join(ROOT, "app");

loadEnv(path.join(ROOT, ".env"));

const PORT = Number(process.env.PORT || 8080);
const SAM_API_KEY = process.env.SAM_API_KEY || "";
const SAM_DESC_LIMIT = Math.min(30, Math.max(0, Number(process.env.SAM_DESC_LIMIT || 12)));
const SAM_POSTED_DAYS = Math.min(365, Math.max(1, Number(process.env.SAM_POSTED_DAYS || 30)));

const SAM_SEARCH = "https://api.sam.gov/opportunities/v2/search";
const SAM_DESC = "https://api.sam.gov/prod/opportunities/v1/noticedesc";

/** @type {Map<string, { text: string, at: number }>} */
const descCache = new Map();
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

async function fetchSamSearch(params) {
  if (!SAM_API_KEY) {
    const err = new Error(
      "SAM_API_KEY is not set. Copy .env.example to .env and add your public API key.",
    );
    err.status = 503;
    throw err;
  }

  const days = Number(params.postedDays) || SAM_POSTED_DAYS;
  const window = postedWindow(days);
  const qs = new URLSearchParams();
  qs.set("api_key", SAM_API_KEY);
  qs.set("postedFrom", params.postedFrom || window.postedFrom);
  qs.set("postedTo", params.postedTo || window.postedTo);
  qs.set("limit", String(Math.min(100, Math.max(1, Number(params.limit) || 25))));
  qs.set("offset", String(Math.max(0, Number(params.offset) || 0)));

  // ptype: o=solicitation, k=combined synopsis, p=presolicitation, r=sources sought
  const ptypes = (params.ptype || "o,k").split(",").map((s) => s.trim()).filter(Boolean);
  for (const p of ptypes) qs.append("ptype", p);

  if (params.title) qs.set("title", params.title);
  if (params.state) qs.set("state", params.state);
  if (params.ncode) qs.set("ncode", params.ncode);
  if (params.typeOfSetAside) qs.set("typeOfSetAside", params.typeOfSetAside);
  if (params.solnum) qs.set("solnum", params.solnum);
  if (params.noticeid) qs.set("noticeid", params.noticeid);
  if (params.organizationName) qs.set("organizationName", params.organizationName);

  const url = `${SAM_SEARCH}?${qs.toString()}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const err = new Error(`SAM.gov returned non-JSON (${res.status}): ${text.slice(0, 200)}`);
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
    const err = new Error(String(msg));
    err.status = res.status;
    throw err;
  }
  return data;
}

async function fetchDescription(noticeId) {
  if (!noticeId) return "";
  const cached = descCache.get(noticeId);
  if (cached && Date.now() - cached.at < DESC_TTL_MS) return cached.text;

  if (!SAM_API_KEY) return "";

  const url = `${SAM_DESC}?noticeid=${encodeURIComponent(noticeId)}&api_key=${encodeURIComponent(SAM_API_KEY)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    const t = await res.text();
    console.warn(`[sam] description ${noticeId} → ${res.status}: ${t.slice(0, 120)}`);
    return "";
  }
  const data = await res.json();
  const plain = stripHtml(data?.description || "");
  descCache.set(noticeId, { text: plain, at: Date.now() });
  return plain;
}

async function mapWithDescriptions(rawList, includeDescriptions, descLimit) {
  const limit = includeDescriptions ? Math.min(descLimit, rawList.length) : 0;
  const out = [];

  // Sequential-ish: small batches of 3 to avoid hammering rate limits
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

  if (url.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      samKeyConfigured: Boolean(SAM_API_KEY),
      descLimit: SAM_DESC_LIMIT,
      postedDaysDefault: SAM_POSTED_DAYS,
    });
    return;
  }

  if (url.pathname === "/api/sam/search") {
    try {
      const params = Object.fromEntries(url.searchParams.entries());
      const includeDescriptions =
        params.includeDescriptions !== "0" && params.includeDescriptions !== "false";
      const descLimit = Number(params.descLimit) || SAM_DESC_LIMIT;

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
          postedFrom: params.postedFrom || postedWindow(Number(params.postedDays) || SAM_POSTED_DAYS).postedFrom,
          postedTo: params.postedTo || postedWindow(Number(params.postedDays) || SAM_POSTED_DAYS).postedTo,
        },
      });
    } catch (e) {
      console.error("[sam/search]", e.message);
      sendJson(res, e.status || 502, {
        error: e.message || "SAM search failed",
        opportunities: [],
      });
    }
    return;
  }

  const descMatch = url.pathname.match(/^\/api\/sam\/description\/([^/]+)$/);
  if (descMatch) {
    try {
      const noticeId = decodeURIComponent(descMatch[1]);
      const text = await fetchDescription(noticeId);
      sendJson(res, 200, { noticeId, descriptionText: text });
    } catch (e) {
      sendJson(res, e.status || 502, { error: e.message || "Description fetch failed" });
    }
    return;
  }

  sendJson(res, 404, { error: "Not found" });
}

function safeAppPath(urlPath) {
  let rel = decodeURIComponent(urlPath.split("?")[0]);
  if (rel === "/" || rel === "") rel = "/index.html";
  const resolved = path.normalize(path.join(APP_DIR, rel));
  if (!resolved.startsWith(APP_DIR)) return null;
  return resolved;
}

function serveStatic(req, res, url) {
  const filePath = safeAppPath(url.pathname);
  if (!filePath) {
    sendText(res, 403, "Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // SPA shell fallback
      if (url.pathname !== "/" && !path.extname(url.pathname)) {
        const index = path.join(APP_DIR, "index.html");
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

server.listen(PORT, () => {
  console.log(`BidForge → http://127.0.0.1:${PORT}`);
  console.log(
    SAM_API_KEY
      ? `SAM.gov proxy ready (desc limit ${SAM_DESC_LIMIT}, posted window ${SAM_POSTED_DAYS}d)`
      : "WARNING: SAM_API_KEY missing — live search will return 503. Copy .env.example → .env",
  );
});
