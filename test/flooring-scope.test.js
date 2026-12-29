import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { flooringScopeItemsFor, saveFlooringScopeChecks, loadFlooringScopeChecks } from "../app/flooring-scope.js";
import { buildComplianceChecklist } from "../app/compliance.js";
import { demoOpp, demoBreakdown } from "./helpers.js";

function memoryStorage() {
  const data = {};
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

describe("flooring scope checklist", () => {
  it("adds required demo, substrate, product, transitions, wages, and bond items for the flooring demo", () => {
    const opp = demoOpp("demo-floor-001");
    const items = flooringScopeItemsFor(opp);
    const ids = items.map((i) => i.id);
    assert.ok(ids.includes("fl_demo"));
    assert.ok(ids.includes("fl_substrate"));
    assert.equal(items.find((i) => i.id === "fl_demo").required, true);
    assert.equal(items.find((i) => i.id === "fl_davis_bacon").required, true);
    assert.equal(items.find((i) => i.id === "fl_bonds").required, true);
    assert.equal(items.find((i) => i.id === "fl_site_visit").required, true);
    assert.equal(items.find((i) => i.id === "fl_license").required, true);
  });

  it("returns no flooring scope items for janitorial demo work", () => {
    const opp = demoOpp("demo-jan-003");
    assert.deepEqual(flooringScopeItemsFor(opp), []);
  });

  it("returns no flooring scope items for the paint demo that only mentions protecting flooring", () => {
    const opp = demoOpp("demo-paint-002");
    assert.deepEqual(flooringScopeItemsFor(opp), []);
  });

  it("feeds flooring scope items into the compliance checklist", () => {
    const opp = demoOpp("demo-floor-001");
    const items = buildComplianceChecklist(opp, opp.dealShape, demoBreakdown(opp));
    assert.ok(items.some((i) => i.id === "fl_substrate" && i.category === "flooring-scope"));
    assert.ok(items.some((i) => i.id === "sam_reps"));
  });

  it("does not add flooring scope items to the heavy IT demo", () => {
    const opp = demoOpp("demo-heavy-008");
    const items = buildComplianceChecklist(opp, opp.dealShape, demoBreakdown(opp));
    assert.equal(items.some((i) => String(i.id).startsWith("fl_")), false);
  });

  it("persists checklist answers per notice", () => {
    const storage = memoryStorage();
    saveFlooringScopeChecks("demo-floor-001", { fl_demo: true }, storage);
    assert.equal(loadFlooringScopeChecks("demo-floor-001", storage).fl_demo, true);
    assert.deepEqual(loadFlooringScopeChecks("other", storage), {});
  });
});
