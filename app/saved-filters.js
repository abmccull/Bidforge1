/**
 * Persist NAICS / PSC capture filters in localStorage.
 * Separate from bidforge-v4 so the federal pipeline schema stays unchanged.
 */

import { normalizeNaics, normalizePsc } from "./flooring-codes.js";

export const SAVED_FILTERS_KEY = "bidforge-capture-filters-v1";

export const EMPTY_FILTERS = {
  ncode: "",
  ccode: "",
  presetId: "",
};

function storageOf(storage) {
  if (storage) return storage;
  if (typeof localStorage !== "undefined") return localStorage;
  return null;
}

export function normalizeSavedFilters(raw = {}) {
  return {
    ncode: normalizeNaics(raw.ncode),
    ccode: normalizePsc(raw.ccode),
    presetId: String(raw.presetId || "").trim().slice(0, 40),
  };
}

export function loadSavedFilters(storage) {
  const store = storageOf(storage);
  if (!store) return { ...EMPTY_FILTERS };
  try {
    const raw = store.getItem(SAVED_FILTERS_KEY);
    if (!raw) return { ...EMPTY_FILTERS };
    return normalizeSavedFilters(JSON.parse(raw));
  } catch {
    return { ...EMPTY_FILTERS };
  }
}

export function saveSavedFilters(filters, storage) {
  const next = normalizeSavedFilters(filters);
  const store = storageOf(storage);
  if (store) store.setItem(SAVED_FILTERS_KEY, JSON.stringify(next));
  return next;
}

export function clearSavedFilters(storage) {
  const store = storageOf(storage);
  if (store) store.removeItem(SAVED_FILTERS_KEY);
  return { ...EMPTY_FILTERS };
}

export function filtersAreActive(filters) {
  const n = normalizeSavedFilters(filters);
  return Boolean(n.ncode || n.ccode);
}
