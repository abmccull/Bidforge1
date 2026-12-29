import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FLOORING_NAICS,
  FLOORING_PSC,
  FILTER_PRESETS,
  normalizeNaics,
  normalizePsc,
  opportunityMatchesCodes,
  isFlooringOpportunity,
} from "../app/flooring-codes.js";
import { DEMO_OPPORTUNITIES } from "../app/data.js";

describe("flooring NAICS / PSC catalog", () => {
  it("lists 238330 as the primary flooring NAICS", () => {
    const primary = FLOORING_NAICS.find((row) => row.role === "primary");
    assert.equal(primary.code, "238330");
    assert.match(primary.sizeStandard, /19\.0 million/);
  });

  it("includes Z2JZ and 7220 and does not treat 5610 as a flooring PSC", () => {
    const codes = FLOORING_PSC.map((row) => row.code);
    assert.ok(codes.includes("Z2JZ"));
    assert.ok(codes.includes("7220"));
    assert.equal(codes.includes("5610"), false);
  });

  it("normalizes NAICS and PSC input", () => {
    assert.equal(normalizeNaics(" 238330 "), "238330");
    assert.equal(normalizeNaics("NAICS"), "");
    assert.equal(normalizePsc("z2jz"), "Z2JZ");
    assert.equal(normalizePsc("bad code"), "");
  });

  it("matches demo flooring on NAICS 238330 and PSC Z2JZ", () => {
    const floor = DEMO_OPPORTUNITIES.find((o) => o.noticeId === "demo-floor-001");
    assert.equal(opportunityMatchesCodes(floor, { ncode: "238330", ccode: "Z2JZ" }), true);
    assert.equal(opportunityMatchesCodes(floor, { ncode: "238340" }), false);
    assert.equal(opportunityMatchesCodes(floor, { ccode: "7220" }), false);
    assert.equal(opportunityMatchesCodes(floor, {}), true);
  });

  it("detects flooring opportunities by NAICS or keywords", () => {
    const floor = DEMO_OPPORTUNITIES.find((o) => o.noticeId === "demo-floor-001");
    const jan = DEMO_OPPORTUNITIES.find((o) => o.noticeId === "demo-jan-003");
    const paint = DEMO_OPPORTUNITIES.find((o) => o.noticeId === "demo-paint-002");
    assert.equal(isFlooringOpportunity(floor), true);
    assert.equal(isFlooringOpportunity(jan), false);
    assert.equal(isFlooringOpportunity(paint), false);
  });

  it("ships Utah and Z2JZ presets", () => {
    assert.ok(FILTER_PRESETS.some((p) => p.id === "ut-flooring" && p.ncode === "238330"));
    assert.ok(FILTER_PRESETS.some((p) => p.id === "z2jz-floor" && p.ccode === "Z2JZ"));
  });
});
