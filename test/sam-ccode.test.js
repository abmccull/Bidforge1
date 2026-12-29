import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBidForgeServer, validateSearchParams } from "../server/index.js";
import { TEST_SAM_KEY, listen, jsonResponse } from "./helpers.js";

describe("SAM PSC / ccode search", () => {
  it("accepts a valid PSC and rejects a malformed one", () => {
    const ok = validateSearchParams({ ncode: "238330", ccode: "z2jz" });
    assert.equal(ok.ok, true);
    assert.equal(ok.params.ncode, "238330");
    assert.equal(ok.params.ccode, "Z2JZ");

    const bad = validateSearchParams({ ccode: "Z2 JZ" });
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => /ccode/i.test(e)));
  });

  it("forwards ncode and ccode to SAM.gov and never returns the API key", async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(String(url));
      if (String(url).includes("/opportunities/v2/search")) {
        return jsonResponse(200, {
          totalRecords: 1,
          opportunitiesData: [
            {
              noticeId: "notice-psc-1",
              title: "Flooring Replacement",
              naicsCode: "238330",
              classificationCode: "Z2JZ",
              description: "https://api.sam.gov/desc/notice-psc-1",
            },
          ],
        });
      }
      return jsonResponse(200, { description: "<p>Install LVT.</p>" });
    };

    const server = createBidForgeServer({
      samApiKey: TEST_SAM_KEY,
      fetchImpl,
      descLimit: 0,
    });
    const http = await listen(server);
    try {
      const res = await fetch(
        http.url("/api/sam/search?ncode=238330&ccode=Z2JZ&state=UT&includeDescriptions=0"),
      );
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.opportunities[0].classificationCode, "Z2JZ");
      assert.equal(JSON.stringify(body).includes(TEST_SAM_KEY), false);
      assert.ok(calls[0].includes("ncode=238330"));
      assert.ok(calls[0].includes("ccode=Z2JZ"));
      assert.ok(calls[0].includes("state=UT"));
    } finally {
      await http.close();
    }
  });
});
