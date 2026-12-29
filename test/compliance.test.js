import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildComplianceChecklist, complianceScore } from "../app/compliance.js";
import { DEMO_OPPORTUNITIES } from "../app/data.js";
import { demoOpp, demoBreakdown } from "./helpers.js";

describe("compliance.js with built-in demo data", () => {
  it("requires LOS, wages, bonding, and site visit items for the flooring set-aside", () => {
    const opp = demoOpp("demo-floor-001");
    const items = buildComplianceChecklist(opp, opp.dealShape, demoBreakdown(opp));
    const ids = items.map((i) => i.id);

    assert.ok(ids.includes("sam_reps"));
    assert.ok(ids.includes("los_plan"));
    assert.ok(ids.includes("ostensible"));
    assert.equal(items.find((i) => i.id === "cert_match").required, true);
    assert.equal(items.find((i) => i.id === "wages").required, true);
    assert.equal(items.find((i) => i.id === "bonding").required, true);
    assert.equal(items.find((i) => i.id === "site_visit").required, true);
  });

  it("adds nonmanufacturer-rule items for the MRO supply demo", () => {
    const opp = demoOpp("demo-supply-004");
    const items = buildComplianceChecklist(opp, opp.dealShape === "unknown" ? "supply" : opp.dealShape, demoBreakdown(opp));
    const nmr = items.find((i) => i.id === "nmr");
    assert.ok(nmr, `expected NMR item for shape ${opp.dealShape}`);
    assert.equal(nmr.required, true);
    assert.ok(items.some((i) => i.id === "brand_equal"));
  });

  it("flags prime labor control when every labor line is sub or hire", () => {
    const opp = demoOpp("demo-driver-006");
    const breakdown = [
      { id: "L1", category: "labor", owner: "hire", description: "Driver" },
      { id: "L2", category: "other", owner: "buy", description: "Vehicle" },
    ];
    const items = buildComplianceChecklist(opp, "light-ops", breakdown);
    assert.ok(items.some((i) => i.id === "prime_labor" && i.required));
  });

  it("does not require set-aside cert match for unrestricted notices", () => {
    const opp = { ...demoOpp("demo-paint-002"), typeOfSetAside: "NONE", typeOfSetAsideDescription: "Unrestricted" };
    const items = buildComplianceChecklist(opp, "trade-sub", []);
    assert.equal(items.find((i) => i.id === "cert_match").required, false);
    assert.equal(items.some((i) => i.id === "los_plan"), false);
  });

  it("scores required Yes/No answers and lists blockers", () => {
    const opp = demoOpp("demo-jan-003");
    const items = buildComplianceChecklist(opp, opp.dealShape, demoBreakdown(opp));
    const required = items.filter((i) => i.required);

    const unanswered = complianceScore(items, {});
    assert.equal(unanswered.done, 0);
    assert.equal(unanswered.total, required.length);
    assert.equal(unanswered.pct, 0);

    const allYes = Object.fromEntries(required.map((i) => [i.id, "yes"]));
    const perfect = complianceScore(items, allYes);
    assert.equal(perfect.pct, 100);
    assert.equal(perfect.blockers.length, 0);

    const withNo = { ...allYes, ostensible: "no" };
    const blocked = complianceScore(items, withNo);
    assert.ok(blocked.pct < 100);
    assert.equal(blocked.blockers.length, 1);
  });

  it("builds a checklist for every demo opportunity", () => {
    for (const raw of DEMO_OPPORTUNITIES) {
      const opp = demoOpp(raw.noticeId);
      const items = buildComplianceChecklist(opp, opp.dealShape, demoBreakdown(opp));
      assert.ok(items.length >= 8, raw.noticeId);
      assert.ok(items.every((i) => i.id && i.label && i.category));
    }
  });
});
