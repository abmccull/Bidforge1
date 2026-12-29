import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createBidForgeServer,
  validateSearchParams,
  validateNoticeId,
  safeAppPath,
} from "../server/index.js";
import { TEST_SAM_KEY, listen, jsonResponse } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_DIR = path.join(ROOT, "app");

function mockFetchFactory(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init, calls.length);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

describe("SAM proxy input validation", () => {
  it("accepts omitted params and normalizes valid filters", () => {
    const empty = validateSearchParams({});
    assert.equal(empty.ok, true);
    assert.deepEqual(empty.params, {});

    const ok = validateSearchParams({
      title: "  flooring  ",
      state: "ut",
      ncode: "238330",
      postedDays: "30",
      limit: "10",
      offset: "0",
      includeDescriptions: "false",
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.params.title, "flooring");
    assert.equal(ok.params.state, "UT");
    assert.equal(ok.params.ncode, "238330");
    assert.equal(ok.params.postedDays, 30);
    assert.equal(ok.params.limit, 10);
    assert.equal(ok.params.offset, 0);
  });

  it("rejects out-of-range and malformed search params", () => {
    const bad = validateSearchParams({
      state: "Utah",
      postedDays: "0",
      limit: "101",
      offset: "-1",
      ncode: "NAICS",
      includeDescriptions: "maybe",
      postedFrom: "2026-08-01",
    });
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => /state/i.test(e)));
    assert.ok(bad.errors.some((e) => /postedDays/i.test(e)));
    assert.ok(bad.errors.some((e) => /limit/i.test(e)));
    assert.ok(bad.errors.some((e) => /offset/i.test(e)));
    assert.ok(bad.errors.some((e) => /ncode/i.test(e)));
    assert.ok(bad.errors.some((e) => /includeDescriptions/i.test(e)));
    assert.ok(bad.errors.some((e) => /postedFrom/i.test(e)));
  });

  it("rejects invalid notice IDs", () => {
    assert.equal(validateNoticeId("abc123").ok, true);
    assert.equal(validateNoticeId("../etc/passwd").ok, false);
    assert.equal(validateNoticeId("id with spaces").ok, false);
    assert.equal(validateNoticeId("").ok, false);
  });
});

describe("static path traversal protection", () => {
  it("resolves files inside app/ and rejects escapes", () => {
    const index = safeAppPath("/", APP_DIR);
    assert.equal(index, path.join(APP_DIR, "index.html"));

    const main = safeAppPath("/main.js", APP_DIR);
    assert.equal(main, path.join(APP_DIR, "main.js"));

    assert.equal(safeAppPath("/../package.json", APP_DIR), null);
    assert.equal(safeAppPath("/../../etc/passwd", APP_DIR), null);
    assert.equal(safeAppPath("/..%2fpackage.json", APP_DIR), null);
    assert.equal(safeAppPath("/%2e%2e/package.json", APP_DIR), null);
    assert.equal(safeAppPath("/foo/../../../etc/passwd", APP_DIR), null);
    assert.equal(safeAppPath("/%00index.html", APP_DIR), null);
  });
});

describe("BidForge HTTP server", () => {
  /** @type {Awaited<ReturnType<typeof listen>>} */
  let http;
  let fetchImpl;
  let clock;

  before(async () => {
    clock = { now: 1_000_000 };
    fetchImpl = mockFetchFactory(async (url) => {
      if (url.includes("/opportunities/v2/search")) {
        return jsonResponse(200, {
          totalRecords: 1,
          limit: 25,
          offset: 0,
          opportunitiesData: [
            {
              noticeId: "notice-floor-1",
              title: "Flooring Replacement",
              solicitationNumber: "W9123826B0041",
              fullParentPathName: "DEPT OF THE ARMY",
              type: "Solicitation",
              typeOfSetAside: "SBA",
              description: "https://api.sam.gov/desc/notice-floor-1",
            },
          ],
        });
      }
      if (url.includes("/noticedesc")) {
        return jsonResponse(200, {
          description: "<p>The Contractor shall install resilient tile.</p>",
        });
      }
      return jsonResponse(404, { error: "unexpected mock url" });
    });

    const server = createBidForgeServer({
      samApiKey: TEST_SAM_KEY,
      fetchImpl,
      now: () => clock.now,
      descTtlMs: 60_000,
      descLimit: 12,
      postedDays: 30,
    });
    http = await listen(server);
  });

  after(async () => {
    await http.close();
  });

  beforeEach(() => {
    fetchImpl.calls.length = 0;
  });

  it("returns health without exposing the API key", async () => {
    const res = await fetch(http.url("/api/health"));
    const body = await res.json();
    const raw = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.samKeyConfigured, true);
    assert.equal(raw.includes(TEST_SAM_KEY), false);
    assert.equal("api_key" in body, false);
    assert.equal("samApiKey" in body, false);
  });

  it("rejects invalid search input without calling SAM.gov", async () => {
    const res = await fetch(http.url("/api/sam/search?state=Utah&limit=999"));
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.match(body.error, /state|limit/i);
    assert.equal(fetchImpl.calls.length, 0);
    assert.equal(JSON.stringify(body).includes(TEST_SAM_KEY), false);
  });

  it("proxies a valid search and never returns the API key to the client", async () => {
    const res = await fetch(http.url("/api/sam/search?title=flooring&state=UT&includeDescriptions=1"));
    const body = await res.json();
    const raw = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.opportunities.length, 1);
    assert.equal(body.opportunities[0].noticeId, "notice-floor-1");
    assert.match(body.opportunities[0].descriptionText, /resilient tile/);
    assert.equal(raw.includes(TEST_SAM_KEY), false);
    assert.ok(fetchImpl.calls.length >= 1);
    assert.ok(fetchImpl.calls[0].url.includes("api_key="));
    assert.ok(fetchImpl.calls[0].url.includes(TEST_SAM_KEY));
    for (const call of fetchImpl.calls) {
      assert.equal(call.url.startsWith("https://api.sam.gov/"), true);
    }
  });

  it("caches notice descriptions for the TTL window", async () => {
    const first = await fetch(http.url("/api/sam/description/notice-cache-2"));
    const firstBody = await first.json();
    assert.equal(first.status, 200);
    assert.match(firstBody.descriptionText, /resilient tile/);
    const descCallsAfterFirst = fetchImpl.calls.filter((c) => c.url.includes("noticedesc")).length;
    assert.equal(descCallsAfterFirst, 1);

    const second = await fetch(http.url("/api/sam/description/notice-cache-2"));
    const secondBody = await second.json();
    assert.equal(second.status, 200);
    assert.equal(secondBody.descriptionText, firstBody.descriptionText);
    const descCallsAfterSecond = fetchImpl.calls.filter((c) => c.url.includes("noticedesc")).length;
    assert.equal(descCallsAfterSecond, 1);

    clock.now += 60_001;
    const third = await fetch(http.url("/api/sam/description/notice-cache-2"));
    assert.equal(third.status, 200);
    const descCallsAfterExpiry = fetchImpl.calls.filter((c) => c.url.includes("noticedesc")).length;
    assert.equal(descCallsAfterExpiry, 2);
    assert.equal(JSON.stringify(await third.json()).includes(TEST_SAM_KEY), false);
  });

  it("rejects invalid description IDs and non-GET methods", async () => {
    const bad = await fetch(http.url("/api/sam/description/not%20valid"));
    assert.equal(bad.status, 400);
    const post = await fetch(http.url("/api/sam/search?title=flooring"), { method: "POST" });
    assert.equal(post.status, 405);
    assert.equal(fetchImpl.calls.length, 0);
  });

  it("redacts the API key if SAM.gov echoes it in an error", async () => {
    const leaky = mockFetchFactory(async () =>
      jsonResponse(403, { errorMessage: `Invalid api_key ${TEST_SAM_KEY}` }),
    );
    const server = createBidForgeServer({
      samApiKey: TEST_SAM_KEY,
      fetchImpl: leaky,
    });
    const local = await listen(server);
    try {
      const res = await fetch(local.url("/api/sam/search?title=flooring"));
      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(JSON.stringify(body).includes(TEST_SAM_KEY), false);
      assert.match(body.error, /\[redacted\]/);
    } finally {
      await local.close();
    }
  });

  it("returns 503 without a key and still hides secrets", async () => {
    const server = createBidForgeServer({
      samApiKey: "",
      fetchImpl: mockFetchFactory(async () => {
        throw new Error("fetch should not run");
      }),
    });
    const local = await listen(server);
    try {
      const health = await (await fetch(local.url("/api/health"))).json();
      assert.equal(health.samKeyConfigured, false);
      const res = await fetch(local.url("/api/sam/search?title=flooring"));
      const body = await res.json();
      assert.equal(res.status, 503);
      assert.match(body.error, /SAM_API_KEY/);
    } finally {
      await local.close();
    }
  });

  it("serves the SPA and blocks path traversal over HTTP", async () => {
    const home = await fetch(http.url("/"));
    assert.equal(home.status, 200);
    assert.match(await home.text(), /BidForge/);

    const encoded = await rawGet(http.port, "/..%2fpackage.json");
    assert.equal(encoded.status, 403);
    const dotted = await rawGet(http.port, "/%2e%2e%2fpackage.json");
    assert.equal(dotted.status, 403);
    const nested = await rawGet(http.port, "/%2e%2e%2f%2e%2e%2fpackage.json");
    assert.equal(nested.status, 403);

    // Node may normalize /../ before the handler; either way the file must not leak.
    const dottedPlain = await rawGet(http.port, "/../package.json");
    assert.ok([403, 404].includes(dottedPlain.status));
    assert.equal(dottedPlain.body.includes("bidforge"), false);

    const pkg = await fetch(http.url("/package.json"));
    assert.equal(pkg.status, 404);

    const outside = path.join(ROOT, "package.json");
    assert.equal(fs.existsSync(outside), true);
  });
});

function rawGet(port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port, path: pathname, method: "GET" },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}
