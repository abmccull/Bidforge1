import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMatrix,
  buildStoryboard,
  generateVolumes,
  critiqueProposal,
  markMatrixAddressed,
  runFullProposalPipeline,
} from "../app/proposal-engine.js";
import { shredSolicitation, synthesizeRfpText } from "../app/shred.js";
import { demoOpp, demoProfile, demoLibrary, demoBreakdown } from "./helpers.js";

describe("proposal-engine.js with built-in demo data", () => {
  const opp = demoOpp("demo-floor-001");
  const profile = demoProfile();
  const library = demoLibrary();
  const breakdown = demoBreakdown(opp);
  const shred = shredSolicitation(synthesizeRfpText(opp), {
    title: opp.title,
    solicitationNumber: opp.solicitationNumber,
  });

  it("maps shredded requirements onto volumes and factors", () => {
    const matrix = buildMatrix(shred);
    assert.equal(matrix.length, shred.requirements.length);
    assert.ok(matrix.every((row) => row.status === "open"));
    assert.ok(matrix.some((row) => /manage|QC|project manager|COR/i.test(row.text) && row.factorId === "F-2"));
    assert.ok(matrix.every((row) => row.proposalSection.includes(row.volume)));
  });

  it("builds a four-factor storyboard grounded in library evidence", () => {
    const storyboard = buildStoryboard(shred, library, opp, breakdown);
    assert.equal(storyboard.themes.length, 4);
    const past = storyboard.themes.find((t) => /past/i.test(t.factorLabel));
    assert.ok(past.evidenceIds.includes("PP-FLOOR01"));
    const mgmt = storyboard.themes.find((t) => /manage/i.test(t.factorLabel));
    assert.deepEqual(mgmt.evidenceIds, ["CAP-PM", "CAP-QC", "CAP-SUB"]);
    assert.match(storyboard.workshareSummary, /prime:/);
    assert.match(storyboard.workshareSummary, /must not claim prime self-performs/);
  });

  it("drafts volumes that cite only library evidence IDs", () => {
    const matrix = buildMatrix(shred);
    const storyboard = buildStoryboard(shred, library, opp, breakdown);
    const volumes = generateVolumes({
      opp,
      profile,
      shred,
      matrix,
      storyboard,
      library,
      breakdown,
      margin: { laborCost: 100000, materialCost: 40000, otherCost: 5000, feeOrMargin: 26100, bidTarget: 171100, walkAway: 160000 },
      quotes: {},
    });

    assert.match(volumes.fullMarkdown, /BidForge Demo LLC/);
    assert.match(volumes.fullMarkdown, /PP-FLOOR01/);
    assert.match(volumes.technical, /Prime does not claim self-performance/);
    assert.match(volumes.management, /CAP-PM/);
    assert.ok(volumes.evidenceUsed.includes("PP-FLOOR01"));
    assert.ok(volumes.evidenceUsed.every((id) => /^(PP|CAP)-/.test(id)));
    const allowed = new Set([
      ...library.pastPerformance.map((p) => p.id),
      ...library.capabilities.map((c) => c.id),
    ]);
    for (const id of volumes.evidenceUsed) {
      assert.equal(allowed.has(id), true, id);
    }
  });

  it("flags empty past performance as NEEDS_HUMAN", () => {
    const emptyLib = { pastPerformance: [], capabilities: library.capabilities };
    const result = runFullProposalPipeline({
      opp,
      profile,
      library: emptyLib,
      breakdown,
      margin: null,
      quotes: {},
      solicitationText: "",
    });
    assert.ok(result.volumes.needsHuman >= 1);
    assert.match(result.volumes.pastPerformance, /NEEDS_HUMAN/);
    assert.equal(result.critique.canExport, false);
    assert.ok(result.critique.blockers.some((b) => /past performance library is empty/i.test(b)));
  });

  it("runs the full pipeline on the flooring demo and marks matrix coverage", () => {
    const result = runFullProposalPipeline({
      opp,
      profile,
      library,
      breakdown,
      margin: { laborCost: 90000, materialCost: 50000, otherCost: 4000, feeOrMargin: 25920, bidTarget: 169920, walkAway: 155000 },
      quotes: {},
      solicitationText: "",
    });

    assert.ok(result.shred.requirements.length > 0);
    assert.equal(result.matrix.length, result.shred.requirements.length);
    assert.equal(result.storyboard.themes.length, 4);
    assert.ok(result.volumes.fullMarkdown.includes(opp.title));
    assert.ok(["open", "addressed", "na"].includes(result.matrix[0].status));
    assert.equal(typeof result.critique.readyScore, "number");
    assert.match(result.solicitationText, /SECTION M/);
  });

  it("does not overwrite N/A matrix rows when marking addressed", () => {
    const matrix = [
      { id: "R-1", text: "Contractor shall install resilient tile flooring", status: "na", mandatory: true },
      { id: "R-2", text: "Contractor shall submit a quality control plan", status: "open", mandatory: true },
    ];
    const marked = markMatrixAddressed(matrix, {
      fullMarkdown: "We will submit a quality control plan and install resilient tile flooring after prep.",
    });
    assert.equal(marked[0].status, "na");
    assert.equal(marked[1].status, "addressed");
  });

  it("scores critique using matrix blockers and evidence", () => {
    const critique = critiqueProposal({
      volumes: { needsHuman: 0, evidenceUsed: ["PP-FLOOR01", "CAP-QC"], fullMarkdown: "ok", priceNarrative: "Target bid $10" },
      matrix: [{ mandatory: true, status: "addressed" }],
      library,
      profile,
    });
    assert.equal(critique.canExport, true);
    assert.ok(critique.readyScore > 50);
    assert.ok(critique.strengths.length >= 1);
  });
});
