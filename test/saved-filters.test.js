import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SAVED_FILTERS_KEY,
  loadSavedFilters,
  saveSavedFilters,
  clearSavedFilters,
  filtersAreActive,
  normalizeSavedFilters,
} from "../app/saved-filters.js";

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
    data,
  };
}

describe("saved NAICS / PSC filters", () => {
  it("returns empty filters when nothing is stored", () => {
    const storage = memoryStorage();
    assert.deepEqual(loadSavedFilters(storage), { ncode: "", ccode: "", presetId: "" });
    assert.equal(filtersAreActive(loadSavedFilters(storage)), false);
  });

  it("persists normalized NAICS and PSC values", () => {
    const storage = memoryStorage();
    const saved = saveSavedFilters({ ncode: "238330", ccode: "z2jz", presetId: "ut-flooring" }, storage);
    assert.equal(saved.ncode, "238330");
    assert.equal(saved.ccode, "Z2JZ");
    assert.equal(JSON.parse(storage.getItem(SAVED_FILTERS_KEY)).ccode, "Z2JZ");
    assert.deepEqual(loadSavedFilters(storage), saved);
    assert.equal(filtersAreActive(saved), true);
  });

  it("drops invalid codes instead of storing them", () => {
    const next = normalizeSavedFilters({ ncode: "floor", ccode: "Z2 JZ", presetId: "x" });
    assert.equal(next.ncode, "");
    assert.equal(next.ccode, "");
  });

  it("clears stored filters", () => {
    const storage = memoryStorage();
    saveSavedFilters({ ncode: "238330" }, storage);
    clearSavedFilters(storage);
    assert.equal(storage.getItem(SAVED_FILTERS_KEY), null);
    assert.equal(filtersAreActive(loadSavedFilters(storage)), false);
  });
});
