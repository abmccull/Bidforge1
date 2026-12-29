import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { DEMO_BID_INVITATION, DEMO_SPEC_BOOK, DEMO_PACKAGE } from "../../app/commercial/demo.js";
import { extractCsiSections, parseInvitationMeta, shredCommercialPackage } from "../../app/commercial/shred.js";
import { runCommercialBidDesk, runDemoCommercialBidDesk } from "../../app/commercial/engine.js";
import { PRICE_PLACEHOLDER, assertNoInventedPrices } from "../../app/commercial/proposal.js";
import { CHECKLIST_DEFS } from "../../app/commercial/scope.js";
import { shredSolicitation } from "../../app/shred.js";
import { buildMatrix } from "../../app/proposal-engine.js";

describe("commercial demo package", () => {
  it("includes invitation and Division 09 sections named in the brief", () => {
    assert.match(DEMO_BID_INVITATION, /Wasatch Peak Construction/);
    assert.match(DEMO_SPEC_BOOK, /SECTION 09 65 19/);
    assert.match(DEMO_SPEC_BOOK, /SECTION 09 68 13/);
    assert.match(DEMO_SPEC_BOOK, /SECTION 09 67 23/);
    assert.equal(DEMO_PACKAGE.specText, DEMO_SPEC_BOOK);
  });
});

describe("commercial shred reuses BidForge shred", () => {
  it("extracts CSI sections and invitation metadata", () => {
    const sections = extractCsiSections(DEMO_SPEC_BOOK);
    const numbers = sections.map((s) => s.number);
    assert.ok(numbers.includes("09 65 19"));
    assert.ok(numbers.includes("09 68 13"));
    assert.ok(numbers.includes("09 67 23"));
    assert.ok(numbers.includes("09 65 16"));
    assert.ok(numbers.includes("09 65 13"));

    const meta = parseInvitationMeta(DEMO_BID_INVITATION);
    assert.equal(meta.projectName, "Jordan Landing Medical Office — Interior Finish Package");
    assert.match(meta.gcName, /Wasatch Peak Construction/);
    assert.equal(meta.bidNumber, "WPC-2027-014");
    assert.match(meta.bidDue, /January 16, 2027/);
  });

  it("keeps federal shall-extraction from shredSolicitation", () => {
    const combined = `${DEMO_BID_INVITATION}\n\n${DEMO_SPEC_BOOK}`;
    const base = shredSolicitation(combined, { title: "demo" });
    assert.ok(base.requirements.length > 0);
    const commercial = shredCommercialPackage({
      invitationText: DEMO_BID_INVITATION,
      specText: DEMO_SPEC_BOOK,
    });
    assert.ok(commercial.baseShred.requirements.length >= base.requirements.length);
    assert.ok(commercial.requirements.some((r) => r.kind === "csi-section"));
    assert.ok(commercial.quantities.some((q) => /LVT/i.test(q.item) && q.verify));
    assert.equal(commercial.flags.moistureTesting, true);
    assert.equal(commercial.flags.atticStock, true);
    assert.equal(commercial.flags.bonding, true);
    assert.ok(commercial.products.some((p) => /0\.55 mm wear layer/i.test(p.name)));
    assert.equal(commercial.alternates.filter((a) => a.id === "ALT-2").length, 1);
    assert.equal(commercial.alternates.find((a) => a.id === "ALT-2")?.kind, "deduct");
  });
});

describe("commercial bid desk pipeline", () => {
  it("returns checklist, RFIs, matrix, and a placeholder-priced draft", () => {
    const fetchMock = mock.fn(() => {
      throw new Error("network should not be used");
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock;
    try {
      const result = runDemoCommercialBidDesk({ pastPerformance: [], capabilities: [] });
      assert.equal(result.ok, true);
      assert.equal(result.submitted, false);
      assert.equal(fetchMock.mock.callCount(), 0);

      const categories = result.checklist.items.map((i) => i.category);
      for (const def of CHECKLIST_DEFS) {
        assert.ok(categories.includes(def.category), `missing checklist category ${def.category}`);
      }
      assert.ok(result.checklist.items.some((i) => i.category === "quantities" && i.status === "verify"));
      assert.ok(result.checklist.items.some((i) => i.category === "wageBond"));

      assert.ok(result.rfis.items.length >= 5);
      assert.ok(result.rfis.items.every((r) => r.send === false && r.status === "draft"));
      assert.match(result.rfis.disclaimer, /does not send/i);
      assert.ok(result.rfis.items.some((r) => /moisture/i.test(r.topic)));
      assert.ok(result.rfis.items.some((r) => /prevailing wage/i.test(r.topic)));
      assert.ok(result.rfis.items.some((r) => /bond/i.test(r.topic)));

      const matrix = buildMatrix(result.shred, result.shred.factors);
      assert.ok(matrix.length > 0);
      assert.ok(result.matrix.length > 0);
      assert.ok(result.matrix.every((row) => row.proposalSection));

      assert.match(result.draft.fullMarkdown, /Plank & Go LLC/);
      assert.match(result.draft.fullMarkdown, /Alec/);
      assert.match(result.draft.fullMarkdown, /PRICE PLACEHOLDER/);
      assert.equal(result.draft.pricePlaceholder, PRICE_PLACEHOLDER);
      assert.ok(result.draft.inclusions.length > 0);
      assert.ok(result.draft.inclusions.some((line) => /09 67 23/.test(line) && !/Alternate-only/.test(line)));
      assert.ok(result.draft.inclusions.some((line) => /Alternate-only: Section 09 61 00/.test(line)));
      assert.equal(
        result.draft.inclusions.some((line) => /^Section 09 61 00/.test(line)),
        false,
      );
      assert.ok(result.draft.exclusions.length > 0);
      assertNoInventedPrices(result.draft.fullMarkdown);
      assert.doesNotMatch(result.draft.fullMarkdown, /\$\s*\d/);
      assert.ok(result.draft.evidenceUsed.includes("CAP-FLR"));
      assert.equal(result.critique.humanMustSend, true);
      assert.equal(result.critique.canExport, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("rejects empty input and never marks a job submitted", () => {
    const empty = runCommercialBidDesk({ invitationText: "  ", specText: "" });
    assert.equal(empty.ok, false);
    const pasted = runCommercialBidDesk({
      invitationText: "Project: Clinic TI\nBid due: March 1, 2027",
      specText: "SECTION 09 65 19 RESILIENT TILE FLOORING\nA. Contractor shall install LVT.\nMoisture testing shall be ASTM F2170.",
    });
    assert.equal(pasted.ok, true);
    assert.equal(pasted.submitted, false);
    assert.match(pasted.draft.fullMarkdown, /PRICE PLACEHOLDER/);
    assert.doesNotMatch(pasted.draft.fullMarkdown, /\$\s*\d/);
  });

  it("redacts source dollar amounts instead of aborting the draft", () => {
    const result = runCommercialBidDesk({
      invitationText:
        "Project: Clinic TI\nBid due: March 1, 2027\nAlternate 1 (Add): Floor prep allowance of $5,000.",
      specText: "SECTION 09 65 19 RESILIENT TILE FLOORING\nA. Contractor shall install LVT.",
    });
    assert.equal(result.ok, true);
    assert.equal(result.submitted, false);
    assert.match(result.draft.fullMarkdown, /PRICE PLACEHOLDER/);
    assert.match(result.draft.fullMarkdown, /SOURCE AMOUNT/);
    assert.doesNotMatch(result.draft.fullMarkdown, /\$\s*\d/);
    assert.ok(result.draft.sourceAmountsRedacted >= 1);
  });

  it("keeps mixed base-and-alternate CSI sections in the base bid", () => {
    const result = runCommercialBidDesk({
      invitationText: "Project: Clinic TI\nBid due: March 1, 2027\nAlternate 1 (Add): Upgrade corridor LVT.",
      specText:
        "SECTION 09 65 19 RESILIENT TILE FLOORING (BASE BID AND ALTERNATE 1)\nA. Base bid: install standard LVT in exam rooms.\nB. Alternate 1: upgrade corridor LVT to wood-look plank.",
    });
    assert.equal(result.ok, true);
    assert.ok(result.draft.inclusions.some((line) => /^Section 09 65 19/.test(line)));
    assert.equal(
      result.draft.inclusions.some((line) => /Alternate-only: Section 09 65 19/.test(line)),
      false,
    );
    assert.match(result.draft.fullMarkdown, /NEEDS_HUMAN: Section 09 65 19/);
  });
});
