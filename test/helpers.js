import { DEMO_OPPORTUNITIES } from "../app/data.js";
import { classifyDealShape, buildWorkBreakdown } from "../app/core.js";
import { sampleLibrary } from "../app/library.js";

export const TEST_SAM_KEY = "SAM-test-secret-key-do-not-leak";

export function demoOpp(noticeId) {
  const opp = DEMO_OPPORTUNITIES.find((o) => o.noticeId === noticeId);
  if (!opp) throw new Error(`Unknown demo opportunity ${noticeId}`);
  const shape = classifyDealShape(opp);
  return { ...opp, ...shape };
}

export function demoProfile() {
  return {
    companyName: "BidForge Demo LLC",
    targetLaborMarginPct: 18,
    targetMaterialMarginPct: 15,
  };
}

export function demoLibrary() {
  return sampleLibrary();
}

export function demoBreakdown(opp) {
  return buildWorkBreakdown(opp, opp.dealShape);
}

export async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    port,
    url: (pathname) => `http://127.0.0.1:${port}${pathname}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export function jsonResponse(status, body) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return text;
    },
    async json() {
      return typeof body === "string" ? JSON.parse(body) : body;
    },
  };
}
