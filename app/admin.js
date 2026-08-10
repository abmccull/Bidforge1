/** Post-award admin helpers and P&L. */

export function emptyAdmin(seedValue = 0) {
  return {
    contractValue: seedValue || 0,
    costs: [],
    invoices: [],
    notes: "",
    kickoffDone: false,
    subPosIssued: false,
    firstInvoiceSent: false,
    nextDeliverable: "",
    corContact: "",
  };
}

export function computePL(admin) {
  const revenue = (admin.invoices || []).reduce((n, i) => n + num(i.amount), 0);
  const cost = (admin.costs || []).reduce((n, c) => n + num(c.amount), 0);
  const contractValue = num(admin.contractValue);
  const spread = revenue - cost;
  const remainingBillable = Math.max(0, contractValue - revenue);
  const marginPct = revenue > 0 ? (spread / revenue) * 100 : 0;
  return {
    revenue: round2(revenue),
    cost: round2(cost),
    spread: round2(spread),
    contractValue: round2(contractValue),
    remainingBillable: round2(remainingBillable),
    marginPct: round2(marginPct),
  };
}

export function addCostLine(admin, line) {
  const costs = [...(admin.costs || []), { id: "c" + Date.now(), date: today(), ...line }];
  return { ...admin, costs };
}

export function addInvoiceLine(admin, line) {
  const invoices = [...(admin.invoices || []), { id: "i" + Date.now(), date: today(), ...line }];
  return { ...admin, invoices };
}

function num(v) {
  const n = parseFloat(String(v ?? "").replace(/[,$]/g, ""));
  return Number.isFinite(n) ? n : 0;
}
function round2(n) {
  return Math.round(n * 100) / 100;
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
