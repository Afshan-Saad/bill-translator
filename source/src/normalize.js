// Cleans the model's raw JSON so it always matches the required Level 1 format.

export const LEVEL1_KEYS = [
  'provider', 'tariff', 'sanctioned_load_kw', 'bill_month', 'reading_date', 'issue_date', 'due_date',
  'previous_reading', 'current_reading', 'units_consumed', 'charges', 'total_charges', 'taxes',
  'total_taxes', 'current_bill', 'arrears', 'payable_within_due_date', 'payable_after_due_date',
];
const NUM_KEYS = ['sanctioned_load_kw', 'previous_reading', 'current_reading', 'units_consumed', 'total_charges',
  'total_taxes', 'current_bill', 'arrears', 'payable_within_due_date', 'payable_after_due_date'];
const CHARGE_TYPES = ['energy', 'fixed', 'fpa', 'quarterly_adjustment', 'surcharge', 'meter_rent', 'subsidy', 'other'];
const TAX_TYPES = ['gst', 'electricity_duty', 'income_tax', 'municipal_tax', 'other_tax'];
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  const credit = /CR\s*$/i.test(s);
  s = s.replace(/rs\.?|pkr|cr|,|\s/gi, '');
  if (s === '' || s === '-') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return credit ? -Math.abs(n) : n;
}

const pad = (n) => String(n).padStart(2, '0');
const year = (y) => (y < 100 ? 2000 + y : y);

export function toDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.]+([A-Za-z]{3})[A-Za-z]*[\s\-\/.,]+(\d{2,4})/);
  if (m && MONTHS[m[2].toLowerCase()]) return `${year(+m[3])}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(+m[1])}`;
  return null;
}

export function toMonth(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(0, 7);
  const m = s.match(/([A-Za-z]{3})[A-Za-z]*[\s\-\/']*(\d{2,4})/);
  if (m && MONTHS[m[1].toLowerCase()]) return `${year(+m[2])}-${pad(MONTHS[m[1].toLowerCase()])}`;
  const n = s.match(/^(\d{1,2})\/(\d{2,4})$/); // "05/26"
  if (n) return `${year(+n[2])}-${pad(+n[1])}`;
  return null;
}

export function providerFromId(billId = '') {
  const id = billId.toUpperCase();
  if (id.startsWith('KESC') || id.startsWith('KE')) return 'KE';
  if (id.startsWith('LESCO')) return 'LESCO';
  if (id.startsWith('IESCO')) return 'IESCO';
  return null;
}

function lines(list, allowed, fallback, negativeType) {
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => {
      let amount = num(x?.amount);
      const type = allowed.includes(x?.type) ? x.type : fallback;
      if (amount !== null && type === negativeType) amount = -Math.abs(amount);
      return { type, amount };
    })
    .filter((x) => x.amount !== null && x.amount !== 0);
}

export function emptyLevel1(provider = null) {
  const o = {};
  for (const k of LEVEL1_KEYS) o[k] = k === 'charges' || k === 'taxes' ? [] : null;
  o.provider = provider;
  return o;
}

export function normalize(raw, billId) {
  const r = raw || {};
  const out = emptyLevel1();
  out.provider = providerFromId(billId) || (['KE', 'LESCO', 'IESCO'].includes(r.provider) ? r.provider : null);
  out.tariff = r.tariff ? String(r.tariff).trim() : null;
  for (const k of NUM_KEYS) out[k] = num(r[k]);
  out.bill_month = toMonth(r.bill_month);
  for (const k of ['reading_date', 'issue_date', 'due_date']) out[k] = toDate(r[k]);
  out.charges = lines(r.charges, CHARGE_TYPES, 'other', 'subsidy');
  out.taxes = lines(r.taxes, TAX_TYPES, 'other_tax');

  const e = r.extra || {};
  const history = (Array.isArray(e.history) ? e.history : [])
    .map((h) => ({ month: toMonth(h?.month), units: num(h?.units), bill: num(h?.bill), payment: num(h?.payment) }))
    .filter((h) => h.month);
  const byMonth = new Map();
  for (const h of history) byMonth.set(h.month, { ...byMonth.get(h.month), ...Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null)) });
  const extra = {
    net_metering: e.net_metering === true,
    net_metering_evidence: Array.isArray(e.net_metering_evidence) ? e.net_metering_evidence.map(String) : [],
    fpa_reference_month: toMonth(e.fpa_reference_month),
    fpa_total: num(e.fpa_total),
    late_payment: (Array.isArray(e.late_payment) ? e.late_payment : [])
      .map((l) => ({ period: l?.period ? String(l.period) : null, surcharge: num(l?.surcharge), payable: num(l?.payable) }))
      .filter((l) => l.surcharge !== null || l.payable !== null),
    history: [...byMonth.values()]
      .map((h) => ({ month: h.month, units: h.units ?? null, bill: h.bill ?? null, payment: h.payment ?? null }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    notes: e.notes ? String(e.notes) : '',
  };
  return { level1: out, extra };
}
