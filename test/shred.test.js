import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shredSolicitation, synthesizeRfpText } from "../app/shred.js";
import { DEMO_OPPORTUNITIES } from "../app/data.js";
import { demoOpp } from "./helpers.js";

describe("shred.js with built-in demo data", () => {
  it("synthesizes an L/M/C RFP from the flooring demo notice", () => {
    const opp = demoOpp("demo-floor-001");
    const text = synthesizeRfpText(opp);
    assert.match(text, /W9123826B0041/);
    assert.match(text, /Flooring Replacement/);
    assert.match(text, /SECTION L/);
    assert.match(text, /SECTION M/);
    assert.match(text, /Factor 1: Technical Approach/);
    assert.match(text, /page limit 15 pages/);
  });

  it("extracts shall requirements, factors, volumes, and page limits", () => {
    const opp = demoOpp("demo-floor-001");
    const shred = shredSolicitation(synthesizeRfpText(opp), {
      title: opp.title,
      solicitationNumber: opp.solicitationNumber,
    });

    assert.equal(shred.meta.title, opp.title);
    assert.equal(shred.meta.solicitationNumber, "W9123826B0041");
    assert.ok(shred.requirements.length >= 6);
    assert.ok(shred.requirements.some((r) => /quality control plan/i.test(r.text)));
    assert.ok(shred.requirements.every((r) => r.id.startsWith("R-")));
    assert.deepEqual(
      shred.factors.map((f) => f.id),
      ["F-1", "F-2", "F-3", "F-4"],
    );
    assert.equal(shred.factors[0].label, "Technical Approach");
    assert.ok(shred.volumes.some((v) => /Technical/i.test(v.label)));
    assert.ok(shred.pageLimits.some((p) => p.pages === 15));
    assert.ok(shred.pageLimits.some((p) => p.pages === 10));
    assert.ok(shred.instructions.some((i) => /font/i.test(i)));
    assert.ok(shred.instructions.some((i) => /SAM/i.test(i)));
  });

  it("picks up mandatory site-visit language from the flooring demo description", () => {
    const opp = demoOpp("demo-floor-001");
    const shred = shredSolicitation(`${synthesizeRfpText(opp)}\nMandatory site visit is required.`);
    assert.ok(shred.instructions.some((i) => /site visit/i.test(i)));
  });

  it("returns default factors and volumes for empty text", () => {
    const shred = shredSolicitation("");
    assert.equal(shred.requirements.length, 0);
    assert.equal(shred.factors.length, 4);
    assert.equal(shred.volumes.length, 3);
    assert.equal(shred.meta.charCount, 0);
  });

  it("shreds synthesized RFPs for every demo opportunity", () => {
    for (const raw of DEMO_OPPORTUNITIES) {
      const text = synthesizeRfpText(raw);
      const shred = shredSolicitation(text, { title: raw.title, solicitationNumber: raw.solicitationNumber });
      assert.ok(shred.requirements.length > 0, raw.noticeId);
      assert.equal(shred.factors.length, 4, raw.noticeId);
      assert.ok(shred.volumes.length >= 3, raw.noticeId);
    }
  });
});
