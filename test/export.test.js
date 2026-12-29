import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runFullProposalPipeline } from "../app/proposal-engine.js";
import { buildComplianceChecklist } from "../app/compliance.js";
import {
  buildHumanReviewChecklist,
  exportComplianceAndOutlineMarkdown,
  exportComplianceAndOutlineHtml,
} from "../app/export.js";
import { demoOpp, demoProfile, demoLibrary, demoBreakdown } from "./helpers.js";

describe("compliance matrix and outline export", () => {
  const opp = demoOpp("demo-floor-001");
  const library = demoLibrary();
  const breakdown = demoBreakdown(opp);
  const pipeline = runFullProposalPipeline({
    opp,
    profile: demoProfile(),
    library,
    breakdown,
    margin: { laborCost: 90000, materialCost: 50000, otherCost: 4000, feeOrMargin: 25920, bidTarget: 169920, walkAway: 155000 },
    quotes: {},
    solicitationText: "",
  });
  const complianceItems = buildComplianceChecklist(opp, opp.dealShape, breakdown);
  const payload = {
    opp,
    matrix: pipeline.matrix,
    storyboard: pipeline.storyboard,
    critique: pipeline.critique,
    volumes: pipeline.volumes,
    complianceItems,
    complianceResponses: { sam_reps: "yes" },
  };

  it("builds a human-review checklist with matrix and NEEDS_HUMAN status", () => {
    const checklist = buildHumanReviewChecklist(payload);
    assert.ok(checklist.length >= 8);
    assert.ok(checklist.every((item) => item.checked === false));
    assert.ok(checklist.some((item) => item.id === "sign_submit"));
    assert.ok(checklist.some((item) => item.id === "matrix_open"));
    assert.ok(checklist.some((item) => /never|outside BidForge/i.test(item.label)));
  });

  it("exports Markdown with matrix, outline, and checklist", () => {
    const md = exportComplianceAndOutlineMarkdown(payload);
    assert.match(md, /# BidForge review package/);
    assert.match(md, /Human-review checklist/);
    assert.match(md, /## Compliance matrix/);
    assert.match(md, /## Proposal outline/);
    assert.match(md, /W9123826B0041/);
    assert.match(md, /\| ID \| Ref \| Requirement \|/);
    assert.match(md, /Technical Approach/);
    assert.match(md, /never submits proposals/);
    assert.match(md, /Authorized official/);
    assert.equal(md.includes("<html"), false);
  });

  it("exports DOCX-friendly HTML with tables and escaped content", () => {
    const html = exportComplianceAndOutlineHtml({
      ...payload,
      opp: { ...opp, title: `Floor <script>alert(1)</script>` },
    });
    assert.match(html, /<!DOCTYPE html>/);
    assert.match(html, /xmlns:w="urn:schemas-microsoft-com:office:word"/);
    assert.match(html, /<table /);
    assert.match(html, /Human-review checklist/);
    assert.match(html, /Compliance matrix/);
    assert.match(html, /Proposal outline/);
    assert.match(html, /☐/);
    assert.equal(html.includes("<script>alert(1)</script>"), false);
    assert.match(html, /Floor &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /never submits proposals/);
  });
});
