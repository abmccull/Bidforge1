/** Commercial Bid Desk pipeline: shred → matrix → checklist → RFIs → grounded draft. */

import { buildMatrix, markMatrixAddressed } from "../proposal-engine.js";
import { shredCommercialPackage } from "./shred.js";
import { buildScopeChecklist } from "./scope.js";
import { buildGcRfis, rfisToMarkdown } from "./rfi.js";
import { draftScopeLetter, critiqueCommercialDraft } from "./proposal.js";
import { commercialLibrary, PLANK_AND_GO_PROFILE } from "./profile.js";
import { DEMO_PACKAGE } from "./demo.js";

export function runCommercialBidDesk({
  invitationText = "",
  specText = "",
  library = null,
  profile = PLANK_AND_GO_PROFILE,
} = {}) {
  const invitation = String(invitationText || "").trim();
  const spec = String(specText || "").trim();
  if (!invitation && !spec) {
    return {
      ok: false,
      error: "Paste or upload a bid invitation and/or Division 09 spec text.",
    };
  }

  const shred = shredCommercialPackage({
    invitationText: invitation,
    specText: spec,
  });
  const lib = commercialLibrary(library);
  let matrix = buildMatrix(shred, shred.factors);
  const checklist = buildScopeChecklist(shred, shred.meta);
  const rfis = buildGcRfis(shred, checklist, shred.meta);
  const draft = draftScopeLetter({
    shred,
    checklist,
    rfis,
    matrix,
    library: lib,
    profile: { ...PLANK_AND_GO_PROFILE, ...(profile || {}) },
    meta: shred.meta,
  });
  matrix = markMatrixAddressed(matrix, { fullMarkdown: draft.fullMarkdown });
  const critique = critiqueCommercialDraft({ draft, matrix, checklist, rfis });

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    meta: shred.meta,
    shred,
    matrix,
    checklist,
    rfis,
    rfiMarkdown: rfisToMarkdown(rfis, shred.meta),
    draft,
    critique,
    invitationText: invitation,
    specText: spec,
    submitted: false,
  };
}

export function runDemoCommercialBidDesk(library) {
  return runCommercialBidDesk({
    invitationText: DEMO_PACKAGE.invitationText,
    specText: DEMO_PACKAGE.specText,
    library,
    profile: PLANK_AND_GO_PROFILE,
  });
}

export { DEMO_PACKAGE, PLANK_AND_GO_PROFILE };
